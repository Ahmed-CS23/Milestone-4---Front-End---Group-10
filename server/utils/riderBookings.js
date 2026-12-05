const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Credit = require("../models/Credit");
const Notification = require("../models/Notification");
const User = require("../models/User");
const today = require("./today");
const { addCredit } = require("./credits");

const dayFormat = { weekday: "short", day: "numeric", month: "short" };

function riderError(status, message) {
   return Object.assign(new Error(message), { status });
}

async function withRiderTransaction(userId, work) {
   return mongoose.connection.transaction(async session => {
      // A write to the rider row serializes independent bookings that share one balance.
      const lock = await mongoose.connection.collection("users").updateOne(
         { _id: userId, verified: true, status: "active" }, { $inc: { riderBookingRevision: 1 } }, { session }
      );
      if (!lock.matchedCount) throw riderError(403, "Your account cannot make this change.");
      return work(session);
   });
}

async function creditLabel(reason, trip, session) {
   const driver = await User.findById(trip.driverId).select("name").session(session).lean();
   const day = new Date(trip.departure).toLocaleDateString("en-GB", dayFormat).replace(",", "");
   return reason + " · " + day + " · " + (driver ? driver.name : "Unknown driver");
}

async function recordRelease(booking, trip, reason, session) {
   const id = "c-release-" + booking._id;
   if (await Credit.exists({ _id: id }).session(session)) return;
   await addCredit(booking.riderId, "released", 1, await creditLabel(reason, trip, session), {
      id, bookingId: booking._id, session
   });
}

async function expiredRequests(userId, now, session = null) {
   const pending = await Booking.find({ riderId: userId, status: "pending" }).session(session).lean();
   const trips = await mongoose.connection.collection("trips")
      .find({ _id: { $in: pending.map(booking => booking.tripId) } }, { session }).toArray();
   const byId = new Map(trips.map(trip => [trip._id, trip]));
   return pending.map(booking => ({ booking, trip: byId.get(booking.tripId) })).filter(({ trip }) =>
      trip && !["cancelled", "removed"].includes(trip.status) && (trip.status === "expired" || new Date(trip.departure).getTime() <= now));
}

async function expireRequests(userId, now = Date.now()) {
   if (!(await expiredRequests(userId, now)).length) return;
   await withRiderTransaction(userId, async session => {
      for (const { booking, trip } of await expiredRequests(userId, now, session)) {
         const result = await Booking.updateOne({ _id: booking._id, status: "pending" }, { status: "expired" }, { session });
         if (result.modifiedCount) await recordRelease(booking, trip, "Request expired", session);
      }
   });
}

async function notifyDriver(trip, type, title, text, session) {
   // Shared createNotification does not accept a session. Use its model for atomic booking writes.
   await new Notification({
      userId: trip.driverId, type, title, text, link: "/driver/trips/" + trip._id, read: false, date: today()
   }).save({ session });
}

module.exports = { riderError, withRiderTransaction, creditLabel, recordRelease, expireRequests, notifyDriver };
