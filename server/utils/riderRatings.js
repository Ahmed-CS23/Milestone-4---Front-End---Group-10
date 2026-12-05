const mongoose = require("mongoose");

function ratingDeadline(trip) {
   const completedAt = trip.completedAt && new Date(trip.completedAt).getTime();
   const start = Number.isFinite(completedAt) ? completedAt : new Date(trip.departure).getTime();
   return start + 7 * 24 * 60 * 60 * 1000;
}

async function publishedRatings(userIds, now = Date.now()) {
   const db = mongoose.connection;
   const ratings = db.collection("ratings");
   const received = await ratings.find({ toId: { $in: userIds }, deleted: { $ne: true } }).toArray();
   const tripIds = [...new Set(received.map(rating => rating.tripId))];
   const trips = await db.collection("trips").find({ _id: { $in: tripIds } }).toArray();
   const counterparts = await ratings.find({
      tripId: { $in: tripIds }, fromId: { $in: userIds }, deleted: { $ne: true }
   }).toArray();
   const byId = new Map(trips.map(trip => [trip._id, trip]));
   return received.filter(rating => {
      const trip = byId.get(rating.tripId);
      return trip && (now >= ratingDeadline(trip) || counterparts.some(other =>
         other.tripId === rating.tripId && other.fromId === rating.toId && other.toId === rating.fromId));
   });
}

module.exports = { ratingDeadline, publishedRatings };
