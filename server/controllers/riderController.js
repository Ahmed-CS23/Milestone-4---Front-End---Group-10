const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Alert = require("../models/Alert");
const User = require("../models/User");
const { newId, showId } = require("../utils/ids");
const { addCredit, getBalance, activeStatuses, hasHold } = require("../utils/credits");
const { ratingDeadline, publishedRatings } = require("../utils/riderRatings");
const { riderError, withRiderTransaction, creditLabel, recordRelease, expireRequests, notifyDriver } = require("../utils/riderBookings");

const openStatuses = ["open", "full"];
const hour = 60 * 60 * 1000;
const trips = () => mongoose.connection.collection("trips");
const ratings = () => mongoose.connection.collection("ratings");
const asJSON = record => record ? showId(null, { ...record }) : null;
const tripFields = {
   driverId: 1, origin: 1, destination: 1, pickup: 1, pickupKm: 1, departure: 1,
   seats: 1, seatsLeft: 1, note: 1, status: 1, seriesId: 1, completedAt: 1
};

function timestamp(date) {
   return new Date(date).getTime();
}

function searchFields(input) {
   if (!input || typeof input !== "object") throw riderError(400, "Enter a route and date.");
   const { origin, destination, date, after = "00:00", before = "23:59", nearby = false } = input;
   if (typeof origin !== "string" || !origin.trim() || origin.length > 120) {
      throw riderError(400, "Choose where you are leaving from.");
   }
   if (typeof destination !== "string" || !destination.trim() || destination.length > 120) {
      throw riderError(400, "Choose a destination.");
   }
   if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw riderError(400, "Choose a valid date.");
   const parsed = new Date(date + "T00:00:00Z");
   if (isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw riderError(400, "Choose a valid date.");
   }
   const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
   if (typeof after !== "string" || typeof before !== "string" || !time.test(after) || !time.test(before) || before <= after) {
      throw riderError(400, "Must be after the start time.");
   }
   if (typeof nearby !== "boolean") throw riderError(400, "Invalid nearby option.");
   return { origin: origin.trim(), destination: destination.trim(), date, after, before, nearby };
}

function alertFilters(input) {
   if (!input || typeof input !== "object" || Array.isArray(input)) throw riderError(400, "Invalid alert filters.");
   const { seats = "", rating = "", distance = "", schedule = false } = input;
   if (!["", "1", "2", "3"].includes(seats) || !["", "4.5", "4.0", "3.5"].includes(rating) ||
      !["", "1", "3", "5"].includes(distance) || typeof schedule !== "boolean") {
      throw riderError(400, "Invalid alert filters.");
   }
   return { seats, rating, distance, schedule };
}

async function driverSummaries(driverIds) {
   const users = await User.find({ _id: { $in: driverIds } }).select("name vehicle vehicleStatus").lean();
   const published = await publishedRatings(driverIds);
   return new Map(users.map(user => {
      const reviews = published.filter(rating => rating.toId === user._id);
      const rating = reviews.length ? reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length : null;
      const vehicle = user.vehicleStatus === "approved" && user.vehicle;
      return [user._id, {
         id: user._id, name: user.name, rating, vehicle: vehicle
            ? { make: vehicle.make, model: vehicle.model, colour: vehicle.colour } : null
      }];
   }));
}

async function searchTrips(req, res) {
   const query = { status: "open", seatsLeft: { $gt: 0 }, driverId: { $ne: req.user.id } };
   const now = Date.now();
   const hasSearch = Object.keys(req.query).length > 0;
   if (!hasSearch) {
      const open = await trips().find(query, { projection: { origin: 1, destination: 1, departure: 1 } }).toArray();
      const upcoming = open.filter(trip => timestamp(trip.departure) > now);
      return res.json({
         origins: [...new Set(upcoming.map(trip => trip.origin))],
         destinations: [...new Set(upcoming.map(trip => trip.destination))]
      });
   }
   if (req.query.nearby !== undefined && !["true", "false"].includes(req.query.nearby)) {
      throw riderError(400, "Invalid nearby option.");
   }
   const search = searchFields({ ...req.query, nearby: req.query.nearby === "true" });
   query.destination = search.destination;
   query.departure = { $gte: search.date + "T" + search.after, $lt: search.date + "T24:00" };
   if (search.nearby) query.pickupKm = { $gte: 0, $lte: 5 };
   else query.origin = search.origin;
   const matched = (await trips().find(query, { projection: tripFields }).sort({ departure: 1 }).toArray())
      .filter(trip => timestamp(trip.departure) > now && trip.departure.slice(11, 16) <= search.before);
   const drivers = await driverSummaries([...new Set(matched.map(trip => trip.driverId))]);
   res.json(matched.map(trip => ({ ...asJSON(trip), driver: drivers.get(trip.driverId) || null })));
}

async function getTrip(req, res) {
   const userId = req.user.id;
   const trip = await trips().findOne({ _id: req.params.id }, { projection: tripFields });
   if (!trip) throw riderError(404, "Trip not found.");
   await expireRequests(userId);
   const now = Date.now();
   const bookings = await Booking.find({ tripId: trip._id, riderId: userId, status: { $in: activeStatuses } });
   const driver = (await driverSummaries([trip.driverId])).get(trip.driverId) || null;
   const completedTrips = await trips().countDocuments({ driverId: trip.driverId, status: "completed" });
   const credits = await getBalance(userId, null, now);
   res.json({ trip: asJSON(trip), driver, completedTrips, credits, ownTrip: trip.driverId === userId, canOfferSeat: req.user.vehicleStatus === "approved",
      booking: bookings.find(booking => hasHold(booking, trip, now)) || null });
}

async function requestSeat(req, res) {
   const { tripId, note = "" } = req.body || {};
   if (typeof tripId !== "string" || !tripId.trim()) throw riderError(400, "Choose a trip.");
   if (typeof note !== "string") throw riderError(400, "Enter a valid note.");
   if (note.length > 200) throw riderError(400, "Note must be 200 characters or fewer (" + note.length + "/200).");
   const userId = req.user.id;
   await expireRequests(userId);
   const booking = await withRiderTransaction(userId, async session => {
      // Coordinate with driver writes to the same trip while validating seat availability.
      const trip = await trips().findOneAndUpdate({ _id: tripId }, { $inc: { riderBookingRevision: 1 } }, { session });
      if (!trip) throw riderError(404, "Trip not found.");
      if (trip.driverId === userId) throw riderError(403, "You can’t request a seat on your own trip.");
      const now = Date.now();
      if (!openStatuses.includes(trip.status) || timestamp(trip.departure) <= now) {
         throw riderError(409, "This trip is no longer open for requests.");
      }
      if (await Booking.exists({ riderId: userId, tripId, status: { $in: activeStatuses } }).session(session)) {
         throw riderError(409, "You already have a pending request on this trip. No new credit was held.");
      }
      if (trip.status === "full" || trip.seatsLeft <= 0) {
         throw riderError(409, "This trip just became full, so your request wasn’t sent and no credit was held.");
      }
      if ((await getBalance(userId, session, now)).available < 1) {
         throw riderError(409, "You need 1 available credit to request a seat. No credit was held.");
      }
      const accepted = await Booking.find({ riderId: userId, status: "accepted" }).session(session).lean();
      const otherTrips = await trips().find({ _id: { $in: accepted.map(item => item.tripId) }, status: { $nin: ["cancelled", "removed", "expired"] } }, { session }).toArray();
      const conflict = otherTrips.find(item => Math.abs(timestamp(item.departure) - timestamp(trip.departure)) < hour);
      if (conflict) {
         const time = new Date(conflict.departure).toLocaleString("en-GB");
         throw riderError(409, "You already have an accepted seat on a trip departing within 60 minutes of this one (" + time + "). Cancel that seat first or choose another time.");
      }
      const created = await new Booking({ tripId, riderId: userId, note }).save({ session });
      await addCredit(userId, "held", -1, await creditLabel("Request", trip, session), { session, bookingId: created.id });
      await notifyDriver(trip, "request", "Seat requested", req.user.name + " requested a seat on your trip.", session);
      return created;
   });
   res.status(201).json(booking);
}

async function cancelBooking(req, res) {
   const result = await withRiderTransaction(req.user.id, async session => {
      const booking = await Booking.findById(req.params.id).session(session);
      if (!booking) throw riderError(404, "Booking not found.");
      if (booking.riderId !== req.user.id) throw riderError(403, "You can only cancel your own booking.");
      const trip = await trips().findOne({ _id: booking.tripId }, { session });
      if (!trip) throw riderError(404, "Trip not found.");
      const now = Date.now();
      if (timestamp(trip.departure) <= now) throw riderError(409, "This trip has already departed.");
      if (!activeStatuses.includes(booking.status) || !openStatuses.includes(trip.status)) {
         throw riderError(409, "This booking can no longer be cancelled.");
      }
      const wasAccepted = booking.status === "accepted";
      booking.status = "cancelled";
      booking.cancelledBy = "rider";
      booking.cancelledAt = new Date(now);
      booking.late = wasAccepted && timestamp(trip.departure) - now <= 2 * hour;
      await booking.save({ session });
      if (wasAccepted) {
         await trips().updateOne({ _id: trip._id }, { $inc: { seatsLeft: 1 }, $set: { status: "open" } }, { session });
      } else {
         await trips().updateOne({ _id: trip._id }, { $inc: { riderBookingRevision: 1 } }, { session });
      }
      await recordRelease(booking, trip, booking.late ? "Late cancellation" : "Cancelled", session);
      await notifyDriver(trip, "cancelled", "Booking cancelled", req.user.name +
         (wasAccepted ? " cancelled their seat." : " cancelled their seat request."), session);
      return { booking, wasAccepted };
   });
   res.json(result);
}

async function myBookings(req, res) {
   const userId = req.user.id;
   await expireRequests(userId);
   const bookings = await Booking.find({ riderId: userId }).lean();
   const linkedTrips = await trips().find({ _id: { $in: bookings.map(booking => booking.tripId) } }, { projection: tripFields }).toArray();
   const byId = new Map(linkedTrips.map(trip => [trip._id, trip]));
   const drivers = await driverSummaries([...new Set(linkedTrips.map(trip => trip.driverId))]);
   const myRatings = await ratings().find({ fromId: userId, tripId: { $in: linkedTrips.map(trip => trip._id) } }).toArray();
   res.json({
      credits: await getBalance(userId), canOfferSeat: req.user.vehicleStatus === "approved",
      bookings: bookings.map(booking => {
         const trip = byId.get(booking.tripId);
         const rating = trip && myRatings.find(entry => entry.tripId === trip._id && entry.toId === trip.driverId);
         return {
            booking: asJSON(booking), trip: asJSON(trip),
            driver: trip ? drivers.get(trip.driverId) || null : null,
            rating: rating ? { stars: rating.stars, deleted: Boolean(rating.deleted) } : null
         };
      })
   });
}

async function rateDriver(req, res) {
   const { stars, review = "" } = req.body || {};
   if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw riderError(400, "Select a rating from 1 to 5 stars.");
   if (typeof review !== "string") throw riderError(400, "Enter a valid review.");
   if (review.length > 300) throw riderError(400, "Review must be 300 characters or fewer (" + review.length + "/300).");
   const userId = req.user.id;
   const saved = await withRiderTransaction(userId, async session => {
      const booking = await Booking.findById(req.params.id).session(session);
      if (!booking) throw riderError(404, "Booking not found.");
      if (booking.riderId !== userId || booking.status !== "completed") {
         throw riderError(403, "Only completed rides you travelled on can be rated.");
      }
      const trip = await trips().findOne({ _id: booking.tripId }, { session });
      if (!trip) throw riderError(404, "Trip not found.");
      if (trip.driverId === userId || trip.status !== "completed") {
         throw riderError(403, "Only completed rides you travelled on can be rated.");
      }
      const match = { tripId: trip._id, fromId: userId, toId: trip.driverId };
      if (await ratings().findOne(match, { session })) throw riderError(409, "You already rated this trip.");
      const deadline = ratingDeadline(trip);
      const now = Date.now();
      if (!Number.isFinite(deadline) || now >= deadline) throw riderError(409, "The 7-day rating window has closed.");
      const rating = { _id: newId(), ...match, stars, review: review.trim(),
         date: new Date(now).toISOString(), flagged: false, deleted: false };
      await ratings().insertOne(rating, { session });
      return asJSON(rating);
   });
   res.status(201).json(saved);
}

async function listAlerts(req, res) {
   res.json(await Alert.find({ userId: req.user.id }).sort({ _id: -1 }));
}

async function saveAlert(req, res) {
   const body = req.body || {};
   const search = searchFields(body.search);
   const filters = alertFilters(body.filters === undefined ? {} : body.filters);
   res.status(201).json(await Alert.create({ userId: req.user.id, search, filters }));
}

async function deleteAlert(req, res) {
   const alert = await Alert.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
   if (!alert) throw riderError(404, "Alert not found.");
   res.json({ id: alert.id });
}

module.exports = { searchTrips, getTrip, requestSeat, cancelBooking, myBookings, rateDriver, listAlerts, saveAlert, deleteAlert };
