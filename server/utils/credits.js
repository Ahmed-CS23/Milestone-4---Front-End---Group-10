const mongoose = require("mongoose");
const Booking = require("../models/Booking");
const Credit = require("../models/Credit");

const activeStatuses = ["pending", "accepted"];
const balanceTypes = ["starting", "earned", "spent", "admin"];

function tripEnded(trip) {
   return trip && ["cancelled", "removed", "expired"].includes(trip.status);
}

function hasHold(booking, trip, now) {
   if (!activeStatuses.includes(booking.status) || tripEnded(trip)) return false;
   return booking.status === "accepted" || !trip || new Date(trip.departure).getTime() > now;
}

async function addCredit(userId, type, amount, label, options = {}) {
   const { id, session, bookingId, adminId, justification } = options;
   const credit = new Credit({ _id: id, userId, type, amount, label, bookingId, adminId, justification });
   return credit.save({ session });
}

async function getBalance(userId, session = null, now = Date.now()) {
   const entries = await Credit.find({ userId, type: { $in: balanceTypes } }).select("amount").session(session).lean();
   const bookings = await Booking.find({ riderId: userId, status: { $in: activeStatuses } }).session(session).lean();
   const trips = await mongoose.connection.collection("trips")
      .find({ _id: { $in: bookings.map(booking => booking.tripId) } }, { session }).toArray();
   const byId = new Map(trips.map(trip => [trip._id, trip]));
   const balance = entries.reduce((total, entry) => total + entry.amount, 0);
   const held = bookings.filter(booking => hasHold(booking, byId.get(booking.tripId), now)).length;
   return { balance, held, available: balance - held };
}

module.exports = { addCredit, getBalance, activeStatuses, hasHold, tripEnded };
