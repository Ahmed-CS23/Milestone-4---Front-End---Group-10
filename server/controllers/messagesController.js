const mongoose = require("mongoose");
const Message = require("../models/Message");
const User = require("../models/User");

const DAY = 24 * 60 * 60 * 1000;

async function isAccepted(tripId, userId) {
   const booking = await mongoose.connection.collection("bookings").findOne({
      tripId: tripId,
      riderId: userId,
      status: { $in: ["accepted", "completed"] }
   });
   return booking !== null;
}

async function findThread(req) {
   const trip = await mongoose.connection.collection("trips").findOne({ _id: req.params.tripId });
   if (!trip) {
      return { status: 404, error: "Trip not found." };
   }

   const myId = req.user._id;
   let otherId = "";
   if (trip.driverId === myId) {
      otherId = typeof req.query.with === "string" ? req.query.with : "";
      if (otherId === "") {
         return { status: 400, error: "Choose which rider to message (?with=riderId)." };
      }
      if (!(await isAccepted(trip._id, otherId))) {
         return { status: 403, error: "Messages are only between a trip’s driver and its accepted riders." };
      }
   }
   else if (await isAccepted(trip._id, myId)) {
      otherId = trip.driverId;
   }
   else {
      return { status: 403, error: "Messages are only between a trip’s driver and its accepted riders." };
   }

   const other = await User.findById(otherId);
   if (!other) {
      return { status: 404, error: "User not found." };
   }

   const closed = Date.now() > new Date(trip.departure).getTime() + DAY;
   return { trip: trip, other: other, closed: closed };
}

async function getThread(req, res) {
   const thread = await findThread(req);
   if (thread.error) {
      return res.status(thread.status).json({ error: thread.error });
   }

   const myId = req.user._id;
   const otherId = thread.other._id;
   const messages = await Message.find({
      tripId: thread.trip._id,
      $or: [
         { fromId: myId, toId: otherId },
         { fromId: otherId, toId: myId }
      ]
   }).sort({ date: 1 });

   res.json({
      trip: {
         id: thread.trip._id,
         driverId: thread.trip.driverId,
         origin: thread.trip.origin,
         destination: thread.trip.destination,
         departure: thread.trip.departure
      },
      with: { id: otherId, name: thread.other.name },
      closed: thread.closed,
      messages: messages
   });
}

async function sendMessage(req, res) {
   const thread = await findThread(req);
   if (thread.error) {
      return res.status(thread.status).json({ error: thread.error });
   }
   if (thread.closed) {
      return res.status(403).json({ error: "This thread closed 24 hours after departure." });
   }

   const body = req.body || {};
   const text = typeof body.text === "string" ? body.text.trim() : "";
   if (text.length === 0) {
      return res.status(400).json({ error: "Write a message before sending." });
   }
   if (text.length > 500) {
      return res.status(400).json({ error: "Messages can be up to 500 characters (" + text.length + "/500)." });
   }

   const message = await Message.create({
      tripId: thread.trip._id,
      fromId: req.user._id,
      toId: thread.other._id,
      text: text
   });

   res.status(201).json({ message: message });
}

module.exports = { getThread, sendMessage };
