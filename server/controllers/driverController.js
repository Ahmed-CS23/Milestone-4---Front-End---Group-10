const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const User = require("../models/User");
const Trip = require("../models/Trip");
const Rating = require("../models/Rating");
const { showId } = require("../utils/ids");
const { addCredit } = require("../utils/credits");
const { recordRelease } = require("../utils/riderBookings");
const { ratingDeadline } = require("../utils/riderRatings");
const {
   HOUR, liveStatuses, trips, ratings, driverError, timestamp, dayText, newTripId, notify,
   checkTripInput, findClash, clashMessage, clashFields, expireOldTrips, tripState
} = require("../utils/driverTrips");

const asJSON = record => record ? showId(null, { ...record }) : null;
const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function requireVehicle(user) {
   if (user.vehicleStatus !== "approved" || !user.vehicle) {
      throw driverError(403, "Register a vehicle and wait for approval before posting trips.");
   }
}

// Loads a trip and checks that the signed-in user is its driver.
async function ownTrip(tripId, userId, session = null) {
   const trip = await trips().findOne({ _id: tripId }, { session });
   if (!trip) throw driverError(404, "Trip not found.");
   if (trip.driverId !== userId) throw driverError(403, "Only the trip's driver can do this.");
   return trip;
}

// Loads a booking, its trip, and checks the driver owns that trip.
async function ownBooking(bookingId, userId, session) {
   const booking = await Booking.findById(bookingId).session(session);
   if (!booking) throw driverError(404, "Request not found.");
   const trip = await ownTrip(booking.tripId, userId, session);
   return { booking, trip };
}

async function riderNames(ids) {
   const users = await User.find({ _id: { $in: ids } }).select("name").lean();
   return new Map(users.map(user => [user._id, user.name]));
}

// GET /api/driver/trips
async function myTrips(req, res) {
   const userId = req.user.id;
   await expireOldTrips(userId);
   const list = await trips().find({ driverId: userId }).sort({ departure: 1 }).toArray();
   const bookings = await Booking.find({ tripId: { $in: list.map(trip => trip._id) } }).lean();
   const names = await riderNames([...new Set(bookings.map(booking => booking.riderId))]);
   const given = await ratings().find({ fromId: userId, tripId: { $in: list.map(trip => trip._id) } }).toArray();
   const now = Date.now();
   res.json(list.map(trip => {
      const own = bookings.filter(booking => booking.tripId === trip._id);
      return {
         ...asJSON(trip),
         state: tripState(trip, now),
         pending: own.filter(booking => booking.status === "pending").length,
         accepted: own.filter(booking => booking.status === "accepted").length,
         travelled: own.filter(booking => booking.status === "completed").length,
         bookings: own.map(booking => ({
            ...asJSON(booking),
            riderName: names.get(booking.riderId) || "Unknown rider",
            rated: given.some(rating => rating.tripId === trip._id && rating.toId === booking.riderId),
            myStars: (given.find(rating => rating.tripId === trip._id && rating.toId === booking.riderId) || {}).stars
         }))
      };
   }));
}

// GET /api/driver/trips/:id (requests and passengers for Manage trip)
async function getTrip(req, res) {
   const userId = req.user.id;
   await expireOldTrips(userId);
   const trip = await ownTrip(req.params.id, userId);
   const bookings = await Booking.find({ tripId: trip._id }).lean();
   const names = await riderNames(bookings.map(booking => booking.riderId));
   const given = await ratings().find({ tripId: trip._id, fromId: userId }).toArray();
   res.json({
      trip: { ...asJSON(trip), state: tripState(trip) },
      bookings: bookings.map(booking => ({
         ...asJSON(booking),
         riderName: names.get(booking.riderId) || "Unknown rider",
         rated: given.some(rating => rating.toId === booking.riderId)
      }))
   });
}

// POST /api/driver/trips (FR-D2)
async function postTrip(req, res) {
   requireVehicle(req.user);
   const values = checkTripInput(req.body, req.user);
   const clash = await findClash(req.user.id, values.departure, null);
   if (clash) throw driverError(409, clashMessage(clash), clashFields(clash));
   const trip = await new Trip({ _id: newTripId("t"), driverId: req.user.id, ...values, seatsLeft: values.seats }).save();
   res.status(201).json({ trip: trip.toJSON() });
}

// PATCH /api/driver/trips/:id (FR-D4): edit before departure and tell accepted riders what changed.
async function editTrip(req, res) {
   const userId = req.user.id;
   requireVehicle(req.user);
   const updated = await mongoose.connection.transaction(async session => {
      const trip = await ownTrip(req.params.id, userId, session);
      if (!liveStatuses.includes(trip.status) || timestamp(trip.departure) <= Date.now()) {
         throw driverError(409, "Only upcoming open or full trips can be edited.");
      }
      const accepted = await Booking.find({ tripId: trip._id, status: "accepted" }).session(session);
      const input = { ...trip, date: undefined, time: undefined, ...req.body };
      if (req.body && (req.body.date || req.body.time) && !req.body.departure) {
         input.departure = (req.body.date || trip.departure.slice(0, 10)) + "T" + (req.body.time || trip.departure.slice(11, 16));
      }
      const values = checkTripInput(input, req.user, { minSeats: accepted.length, editing: true });
      const clash = await findClash(userId, values.departure, trip._id, session);
      if (clash) throw driverError(409, clashMessage(clash), clashFields(clash));

      const changes = [];
      if (values.origin !== trip.origin || values.destination !== trip.destination) {
         changes.push("route is now " + values.origin + " → " + values.destination);
      }
      if (values.pickup !== trip.pickup) changes.push("pickup is now " + values.pickup);
      if (values.departure !== trip.departure) {
         changes.push("departure is now " + dayText(values.departure) + " at " + values.departure.slice(11, 16));
      }
      if (values.seats !== trip.seats) changes.push("seats changed from " + trip.seats + " to " + values.seats);
      if (values.note !== (trip.note || "")) changes.push("note updated");
      if (changes.length === 0) return { trip, notified: 0 };

      const seatsLeft = values.seats - accepted.length;
      const set = { ...values, seatsLeft, status: seatsLeft === 0 ? "full" : "open", lastChange: changes.join("; ") };
      // The revision bump makes concurrent seat requests on this trip retry (same lock the rider code uses).
      const saved = await trips().findOneAndUpdate({ _id: trip._id },
         { $set: set, $inc: { riderBookingRevision: 1 } }, { session, returnDocument: "after" });
      for (const booking of accepted) {
         await notify(booking.riderId, "trip-changed", "Trip changed",
            req.user.name + " changed your trip on " + dayText(trip.departure) + ": " + set.lastChange + ".",
            "/rider/rides", session);
      }
      return { trip: saved, notified: accepted.length };
   });
   res.json({ trip: asJSON(updated.trip), notified: updated.notified });
}

// DELETE /api/driver/trips/:id (FR-D5): cancel, release every held credit, tell the riders.
async function cancelTrip(req, res) {
   const userId = req.user.id;
   const result = await mongoose.connection.transaction(async session => {
      const trip = await ownTrip(req.params.id, userId, session);
      if (!liveStatuses.includes(trip.status) || timestamp(trip.departure) <= Date.now()) {
         throw driverError(409, "Only upcoming open or full trips can be cancelled.");
      }
      const reason = req.body && typeof req.body.reason === "string" ? req.body.reason.trim().slice(0, 200) : "";
      await trips().updateOne({ _id: trip._id },
         { $set: { status: "cancelled", cancelledAt: new Date().toISOString(), cancelReason: reason }, $inc: { riderBookingRevision: 1 } },
         { session });
      const affected = await Booking.find({ tripId: trip._id, status: { $in: ["pending", "accepted"] } }).session(session);
      for (const booking of affected) {
         booking.status = "cancelled";
         booking.cancelledBy = "driver";
         booking.cancelledAt = new Date();
         await booking.save({ session });
         await recordRelease(booking, trip, "Trip cancelled by driver", session);
         await notify(booking.riderId, "cancelled", "Trip cancelled",
            req.user.name + " cancelled the trip on " + dayText(trip.departure) + ". Your credit was released." +
            (reason ? " Reason: " + reason : ""), "/rider/rides", session);
      }
      return { id: trip._id, released: affected.length };
   });
   res.json({ trip: { id: result.id, status: "cancelled" }, released: result.released });
}

// PATCH /api/driver/bookings/:id/accept (FR-D3)
async function acceptRequest(req, res) {
   const userId = req.user.id;
   const saved = await mongoose.connection.transaction(async session => {
      const { booking, trip } = await ownBooking(req.params.id, userId, session);
      if (booking.status !== "pending") throw driverError(409, "This request is no longer pending.");
      if (!liveStatuses.includes(trip.status) || timestamp(trip.departure) <= Date.now()) {
         throw driverError(409, "This trip is no longer open.");
      }
      const updated = await trips().findOneAndUpdate({ _id: trip._id, seatsLeft: { $gt: 0 } },
         { $inc: { seatsLeft: -1, riderBookingRevision: 1 } }, { session, returnDocument: "after" });
      if (!updated) throw driverError(409, "No seats left. The request stays on the waitlist.");
      if (updated.seatsLeft === 0) await trips().updateOne({ _id: trip._id }, { $set: { status: "full" } }, { session });
      booking.status = "accepted";
      await booking.save({ session });
      await notify(booking.riderId, "accepted", "Request accepted",
         req.user.name + " accepted your request for " + dayText(trip.departure) + ".", "/rider/rides", session);
      return { booking, seatsLeft: updated.seatsLeft };
   });
   res.json({ booking: saved.booking.toJSON(), seatsLeft: saved.seatsLeft, full: saved.seatsLeft === 0 });
}

// PATCH /api/driver/bookings/:id/decline (FR-D3): optional reason, the held credit goes back.
async function declineRequest(req, res) {
   const userId = req.user.id;
   const reason = req.body && typeof req.body.reason === "string" ? req.body.reason.trim() : "";
   if (reason.length > 200) throw driverError(400, "Reason must be 200 characters or fewer (" + reason.length + "/200).");
   const booking = await mongoose.connection.transaction(async session => {
      const found = await ownBooking(req.params.id, userId, session);
      if (found.booking.status !== "pending") throw driverError(409, "This request is no longer pending.");
      found.booking.status = "declined";
      found.booking.declineReason = reason;
      await found.booking.save({ session });
      await trips().updateOne({ _id: found.trip._id }, { $inc: { riderBookingRevision: 1 } }, { session });
      await recordRelease(found.booking, found.trip, "Request declined", session);
      await notify(found.booking.riderId, "declined", "Request declined",
         req.user.name + " declined your request for " + dayText(found.trip.departure) + "." +
         (reason ? " Reason: " + reason : ""), "/rider/rides", session);
      return found.booking;
   });
   res.json({ booking: booking.toJSON() });
}

// POST /api/driver/trips/:id/complete (FR-D7). Body: { "noShows": ["bookingId", ...] }
async function completeTrip(req, res) {
   const userId = req.user.id;
   const noShows = req.body && req.body.noShows !== undefined ? req.body.noShows : [];
   if (!Array.isArray(noShows) || noShows.some(id => typeof id !== "string")) {
      throw driverError(400, "noShows must be a list of booking ids.");
   }
   await expireOldTrips(userId);
   const summary = await mongoose.connection.transaction(async session => {
      const trip = await ownTrip(req.params.id, userId, session);
      if (trip.status === "completed") throw driverError(409, "This trip is already completed.");
      if (trip.status === "expired") throw driverError(409, "More than 48 hours passed, so the trip expired.");
      if (!liveStatuses.includes(trip.status)) throw driverError(409, "Only open or full trips can be completed.");
      const since = Date.now() - timestamp(trip.departure);
      if (since < 0) throw driverError(409, "You can mark the trip as completed after it departs.");

      const accepted = await Booking.find({ tripId: trip._id, status: "accepted" }).session(session);
      const unknown = noShows.filter(id => !accepted.some(booking => booking._id === id));
      if (unknown.length) throw driverError(400, "Some no-shows are not accepted riders on this trip.");

      const day = dayText(trip.departure);
      const rows = [];
      for (const booking of accepted) {
         const travelled = !noShows.includes(booking._id);
         booking.status = travelled ? "completed" : "no_show";
         await booking.save({ session });
         await addCredit(booking.riderId, "spent", -1,
            travelled ? "Ride with " + req.user.name : "Did not travel · " + day,
            { id: "c-spent-" + booking._id, bookingId: booking._id, session });
         if (travelled) {
            await notify(booking.riderId, "rating", "Rate your driver",
               "Your trip with " + req.user.name + " is complete. How was it?", "/rider/rate/" + booking._id, session);
         }
         rows.push({ bookingId: booking._id, riderId: booking.riderId, travelled });
      }
      const earned = rows.filter(row => row.travelled).length;
      if (earned > 0) {
         await addCredit(userId, "earned", earned, "Trip completed · " + day, { id: "c-earned-" + trip._id, session });
      }
      // Requests still waiting at completion can no longer be accepted.
      const waiting = await Booking.find({ tripId: trip._id, status: "pending" }).session(session);
      for (const booking of waiting) {
         booking.status = "expired";
         await booking.save({ session });
         await recordRelease(booking, trip, "Request expired", session);
      }
      await trips().updateOne({ _id: trip._id },
         { $set: { status: "completed", completedAt: new Date().toISOString() }, $inc: { riderBookingRevision: 1 } }, { session });
      return { earned, riders: rows, deadline: new Date(timestamp(trip.departure) + 48 * HOUR).toISOString() };
   });
   res.json({ trip: { id: req.params.id, status: "completed" }, earned: summary.earned, riders: summary.riders });
}

// POST /api/driver/trips/:id/ratings (FR-D8). Body: { "ratings": [{ "riderId", "stars", "review" }] }
async function rateRiders(req, res) {
   const userId = req.user.id;
   const list = req.body && Array.isArray(req.body.ratings) ? req.body.ratings : null;
   if (!list || list.length === 0) throw driverError(400, "Rate at least one rider.");
   const fields = {};
   for (const item of list) {
      const key = item && typeof item.riderId === "string" ? item.riderId : "rider";
      if (!item || !Number.isInteger(item.stars) || item.stars < 1 || item.stars > 5) {
         fields[key] = "Select a rating from 1 to 5 stars.";
      }
      else if (item.review !== undefined && typeof item.review !== "string") {
         fields[key] = "Enter a valid review.";
      }
      else if ((item.review || "").length > 300) {
         fields[key] = "Review must be 300 characters or fewer (" + item.review.length + "/300).";
      }
   }
   if (Object.keys(fields).length) throw driverError(400, "Fix the ratings to continue", fields);

   const saved = await mongoose.connection.transaction(async session => {
      const trip = await ownTrip(req.params.id, userId, session);
      if (trip.status !== "completed") throw driverError(409, "You can rate riders after the trip is completed.");
      if (Date.now() >= ratingDeadline(trip)) throw driverError(409, "The 7-day rating window has closed.");
      const travelled = await Booking.find({ tripId: trip._id, status: "completed" }).session(session);
      const created = [];
      for (const item of list) {
         if (!travelled.some(booking => booking.riderId === item.riderId)) {
            throw driverError(403, "You can only rate riders who travelled on this trip.");
         }
         const match = { tripId: trip._id, fromId: userId, toId: item.riderId };
         if (await ratings().findOne(match, { session })) throw driverError(409, "You already rated this rider for this trip.");
         const rating = await new Rating({ ...match, stars: item.stars, review: (item.review || "").trim() }).save({ session });
         created.push(rating.toJSON());
      }
      return created;
   });
   res.status(201).json({ ratings: saved });
}

// GET /api/driver/schedule
async function getSchedule(req, res) {
   res.json({ schedule: req.user.schedule || [] });
}

// PUT /api/driver/schedule (FR-D6). Body: { "schedule": [{ "day": "Sun", "start": "08:00", "end": "09:15", "course": "SWE 363" }] }
async function saveSchedule(req, res) {
   const list = req.body && Array.isArray(req.body.schedule) ? req.body.schedule : null;
   if (!list) throw driverError(400, "Send the schedule as a list of classes.");
   if (list.length > 60) throw driverError(400, "A schedule can have at most 60 classes.");
   const fields = {};
   const clean = list.map((item, index) => {
      const row = item && typeof item === "object" ? item : {};
      const course = typeof row.course === "string" ? row.course.trim() : "";
      if (!dayNames.includes(row.day)) fields["row" + (index + 1)] = "Row " + (index + 1) + ": choose a day from Sun to Sat.";
      else if (!clock.test(row.start || "") || !clock.test(row.end || "")) fields["row" + (index + 1)] = "Row " + (index + 1) + ": use times like 08:00.";
      else if (row.end <= row.start) fields["row" + (index + 1)] = "Row " + (index + 1) + ": the class must end after it starts.";
      else if (!course || course.length > 40) fields["row" + (index + 1)] = "Row " + (index + 1) + ": enter the course (up to 40 characters).";
      return { day: row.day, start: row.start, end: row.end, course };
   });
   const count = Object.keys(fields).length;
   if (count) throw driverError(400, "Fix " + count + (count === 1 ? " row" : " rows") + " to continue", fields);
   clean.sort((a, b) => dayNames.indexOf(a.day) - dayNames.indexOf(b.day) || a.start.localeCompare(b.start));
   await User.updateOne({ _id: req.user.id }, { $set: { schedule: clean } });
   res.json({ schedule: clean });
}

// POST /api/driver/recurring (FR-D6). Body: { "trips": [{ origin, destination, pickup, departure, seats }] }
// All or nothing (NFR-12): every trip is checked before any is saved.
async function createRecurring(req, res) {
   requireVehicle(req.user);
   const list = req.body && Array.isArray(req.body.trips) ? req.body.trips : null;
   if (!list || list.length === 0) throw driverError(400, "Choose at least one weekly trip.");
   if (list.length > 150) throw driverError(400, "A series can have at most 150 trips.");
   const clean = list.map((item, index) => {
      try {
         return checkTripInput(item, req.user, { termOnly: true });
      }
      catch (error) {
         throw driverError(400, "Trip " + (index + 1) + ": " + error.message, error.fields);
      }
   });
   const ordered = [...clean].sort((a, b) => a.departure.localeCompare(b.departure));
   for (let i = 1; i < ordered.length; i++) {
      if (timestamp(ordered[i].departure) - timestamp(ordered[i - 1].departure) < HOUR) {
         throw driverError(409, "Two trips in this series are within 60 minutes (" + ordered[i].departure.replace("T", " ") + ").");
      }
   }
   const seriesId = newTripId("s");
   const created = await mongoose.connection.transaction(async session => {
      for (const item of ordered) {
         const clash = await findClash(req.user.id, item.departure, null, session);
         if (clash) throw driverError(409, clashMessage(clash));
      }
      const docs = ordered.map(item => ({ _id: newTripId("t"), driverId: req.user.id, ...item, seatsLeft: item.seats, seriesId }));
      return Trip.insertMany(docs, { session });
   });
   res.status(201).json({ seriesId, count: created.length, trips: created.map(trip => trip.toJSON()) });
}

module.exports = {
   myTrips, getTrip, postTrip, editTrip, cancelTrip, acceptRequest, declineRequest,
   completeTrip, rateRiders, getSchedule, saveSchedule, createRecurring
};
