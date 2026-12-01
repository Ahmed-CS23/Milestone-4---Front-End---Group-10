const mongoose = require("mongoose");
const User = require("../models/User");
const today = require("../utils/today");

function text(value) {
   return typeof value === "string" ? value.trim() : "";
}

async function getProfile(req, res) {
   const person = await User.findOne({ _id: req.params.id, role: "user" });
   if (!person) {
      return res.status(404).json({ error: "User not found." });
   }

   const db = mongoose.connection;
   const ratings = await db.collection("ratings")
      .find({ toId: person._id, deleted: { $ne: true } })
      .sort({ date: -1 })
      .toArray();

   let total = 0;
   for (let i = 0; i < ratings.length; i++) {
      total = total + ratings[i].stars;
   }
   const average = ratings.length > 0 ? Math.round((total / ratings.length) * 10) / 10 : null;

   const tripsDriven = await db.collection("trips").countDocuments({ driverId: person._id, status: "completed" });
   const tripsRidden = await db.collection("bookings").countDocuments({ riderId: person._id, status: "completed" });
   const lateCancellations = await db.collection("bookings").countDocuments({ riderId: person._id, status: "cancelled", late: true });

   const fromUsers = await User.find({ _id: { $in: ratings.map(r => r.fromId) } });
   const trips = await db.collection("trips").find({ _id: { $in: ratings.map(r => r.tripId) } }).toArray();

   const reviews = [];
   for (let i = 0; i < ratings.length; i++) {
      const r = ratings[i];
      const from = fromUsers.find(u => u._id === r.fromId);
      const trip = trips.find(t => t._id === r.tripId);
      reviews.push({
         id: r._id,
         stars: r.stars,
         review: r.review || "",
         date: r.date,
         fromId: r.fromId,
         fromName: from ? from.name : "Deleted user",
         fromRole: trip && trip.driverId === r.fromId ? "Driver" : "Rider"
      });
   }

   let vehicle = null;
   if (person.vehicleStatus === "approved" && person.vehicle) {
      vehicle = { make: person.vehicle.make, model: person.vehicle.model, colour: person.vehicle.colour };
   }

   res.json({
      id: person._id,
      name: person.name,
      isDriver: person.vehicleStatus === "approved",
      vehicle: vehicle,
      stats: {
         rating: average,
         ratingCount: ratings.length,
         completedTrips: tripsDriven + tripsRidden,
         lateCancellations: lateCancellations
      },
      reviews: reviews
   });
}

async function updateVehicle(req, res) {
   const user = req.user;
   if (user.role !== "user") {
      return res.status(403).json({ error: "Only riders and drivers can register a vehicle." });
   }

   const body = req.body || {};
   const plate = text(body.plate).replace(/\s/g, "").toUpperCase();
   const fields = {};

   if (text(body.make) === "") {
      fields.make = "Enter the vehicle’s make.";
   }
   if (text(body.model) === "") {
      fields.model = "Enter the vehicle’s model.";
   }
   if (text(body.colour) === "") {
      fields.colour = "Enter the vehicle’s colour.";
   }
   if (!/^[0-9]{1,4}[A-Z]{3}$/.test(plate)) {
      fields.plate = "Enter the plate as 1–4 digits and 3 letters.";
   }
   else if (await User.exists({ "vehicle.plate": plate, _id: { $ne: user._id } })) {
      fields.plate = "This plate is already registered to another account.";
   }
   if (![1, 2, 3, 4, 5, 6, 7].includes(Number(body.capacity))) {
      fields.capacity = "Capacity must be a whole number from 1 to 7.";
   }

   const count = Object.keys(fields).length;
   if (count > 0) {
      return res.status(400).json({ error: "Fix " + count + (count === 1 ? " field" : " fields") + " to continue", fields: fields });
   }

   user.vehicle = {
      make: text(body.make),
      model: text(body.model),
      colour: text(body.colour),
      plate: plate,
      capacity: Number(body.capacity)
   };
   user.vehicleStatus = "pending";
   user.rejectReason = "";
   user.vehicleSubmittedAt = today();
   await user.save();

   res.json({ user: user });
}

module.exports = { getProfile, updateVehicle };
