const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Notification = require("../models/Notification");
const today = require("./today");
const { recordRelease } = require("./riderBookings");

const HOUR = 60 * 60 * 1000;
const TERM_END = "2026-12-17T23:59";
const liveStatuses = ["open", "full"];
const timeFormat = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;
const dayFormat = { weekday: "short", day: "numeric", month: "short" };

const trips = () => mongoose.connection.collection("trips");
const ratings = () => mongoose.connection.collection("ratings");

function driverError(status, message, fields) {
   return Object.assign(new Error(message), { status, fields });
}

function timestamp(departure) {
   return new Date(departure).getTime();
}

function dayText(departure) {
   return new Date(departure).toLocaleDateString("en-GB", dayFormat).replace(",", "");
}

// Team plan: new ids are a letter + Date.now(). The counter keeps ids unique inside one request.
let counter = 0;
function newTripId(prefix) {
   counter = (counter + 1) % 1000;
   return prefix + Date.now() + "-" + counter;
}

// Same shape as the shared createNotification, but it can join a transaction.
async function notify(userId, type, title, text, link, session) {
   await new Notification({ userId, type, title, text, link: link || "", read: false, date: today() }).save({ session });
}

// Checks one trip from the form (FR-D2). Returns the clean values or throws 400 with field errors.
function checkTripInput(input, user, options = {}) {
   const fields = {};
   const body = input && typeof input === "object" ? input : {};
   const capacity = user.vehicle ? user.vehicle.capacity : 0;
   const origin = typeof body.origin === "string" ? body.origin.trim() : "";
   const destination = typeof body.destination === "string" ? body.destination.trim() : "";
   const pickup = typeof body.pickup === "string" ? body.pickup.trim() : "";
   const note = typeof body.note === "string" ? body.note.trim() : "";
   let departure = typeof body.departure === "string" ? body.departure : "";
   if (!departure && typeof body.date === "string" && typeof body.time === "string") {
      departure = body.date + "T" + body.time;
   }
   const seats = Number(body.seats);

   if (!origin || origin.length > 120) fields.origin = "Choose where the trip starts.";
   if (!destination || destination.length > 120) fields.destination = "Choose where the trip ends.";
   if (origin && destination && origin.toLowerCase() === destination.toLowerCase()) {
      fields.destination = "Origin and destination must be different.";
   }
   if (pickup.length > 120) fields.pickup = "Choose a pickup point from the list.";
   if (note.length > 200) fields.note = "Keep the note to 200 characters or fewer.";
   if (!timeFormat.test(departure) || isNaN(timestamp(departure))) {
      fields.time = "Enter the departure date and time.";
   }
   else if (timestamp(departure) <= (options.now || Date.now())) {
      fields.time = options.editing ? "Departure can’t be moved into the past." : "The departure must be in the future.";
   }
   else if (options.termOnly && departure > TERM_END) {
      fields.time = "Must be on or before Thu 17 Dec 2026 (end of Term 261).";
   }
   if (!Number.isInteger(seats) || seats < 1 || seats > capacity) {
      fields.seats = "Seats must be between 1 and " + capacity + " (your vehicle’s capacity).";
   }
   else if (options.minSeats && seats < options.minSeats) {
      fields.seats = "Seats can’t be lower than the " + options.minSeats + " riders already accepted.";
   }

   const count = Object.keys(fields).length;
   if (count > 0) {
      throw driverError(400, count === 1 ? Object.values(fields)[0] : "Fix " + count + " fields to continue", fields);
   }
   return { origin, destination, pickup: pickup || origin, departure, seats, note };
}

// FR-D2: no two live trips of the same driver within 60 minutes of each other.
async function findClash(driverId, departure, ignoreId, session) {
   const time = timestamp(departure);
   const live = await trips().find({ driverId, status: { $in: liveStatuses }, _id: { $ne: ignoreId } }, { session }).toArray();
   return live.find(trip => Math.abs(timestamp(trip.departure) - time) < HOUR) || null;
}

function clashMessage(trip) {
   return "You already have a published trip departing within 60 minutes: " + dayText(trip.departure) + " at " +
      trip.departure.slice(11, 16) + " (" + trip.origin + " → " + trip.destination + ").";
}

function clashFields(trip) {
   return { time: "Within 60 minutes of your " + trip.departure.slice(11, 16) + " trip that day.", conflict: clashMessage(trip) };
}

// FR-D7 step 4: open or full trips 48 hours after departure expire with no credits; riders' holds are released.
async function expireOldTrips(driverId, now = Date.now()) {
   const live = await trips().find({ driverId, status: { $in: liveStatuses } }).toArray();
   const old = live.filter(trip => now - timestamp(trip.departure) > 48 * HOUR);
   for (const trip of old) {
      await mongoose.connection.transaction(async session => {
         const result = await trips().updateOne({ _id: trip._id, status: { $in: liveStatuses } },
            { $set: { status: "expired" } }, { session });
         if (!result.modifiedCount) return;
         const held = await Booking.find({ tripId: trip._id, status: { $in: ["pending", "accepted"] } }).session(session);
         for (const booking of held) {
            booking.status = "expired";
            await booking.save({ session });
            await recordRelease(booking, trip, "Trip expired", session);
         }
      });
   }
}

// Open / full trips after departure show as "awaiting" for 48 hours (FR-D7).
function tripState(trip, now = Date.now()) {
   if (!liveStatuses.includes(trip.status)) return trip.status;
   return timestamp(trip.departure) <= now ? "awaiting" : trip.status;
}

module.exports = {
   HOUR, TERM_END, liveStatuses, trips, ratings, driverError, timestamp, dayText, newTripId, notify,
   checkTripInput, findClash, clashMessage, clashFields, expireOldTrips, tripState
};
