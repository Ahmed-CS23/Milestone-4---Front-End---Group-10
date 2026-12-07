require("dotenv").config();
require("../config/env");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/User");
const Notification = require("../models/Notification");
const Message = require("../models/Message");
const sampleData = require("./sampleData");
const seedAdmin = require("./adminSeed");

function withMongoId(item) {
   const copy = { ...item, _id: item.id };
   delete copy.id;
   return copy;
}

async function seed() {
   await mongoose.connect(process.env.MONGO_URI);

   await User.deleteMany({});
   await Notification.deleteMany({});
   await Message.deleteMany({});

   for (let i = 0; i < sampleData.users.length; i++) {
      const user = withMongoId(sampleData.users[i]);
      user.passwordHash = await bcrypt.hash(user.password, 10);
      delete user.password;
      await User.create(user);
   }

   const collections = ["trips", "bookings", "credits"];
   for (let i = 0; i < collections.length; i++) {
      const name = collections[i];
      await mongoose.connection.collection(name).deleteMany({});
      await mongoose.connection.collection(name).insertMany(sampleData[name].map(withMongoId));
   }

   const DAY = 24 * 60 * 60 * 1000;
   const later = new Date(Date.now() + 2 * DAY - new Date().getTimezoneOffset() * 60000);
   const soon = later.toISOString().substring(0, 16);
   await mongoose.connection.collection("trips").insertOne({
      _id: "t4", driverId: "u2", origin: "Al-Rakah", destination: "KFUPM Gate 2", pickup: "Pharmacy corner",
      departure: soon, seats: 3, seatsLeft: 2, note: "", status: "open"
   });
   await mongoose.connection.collection("bookings").insertOne({ _id: "b4", tripId: "t4", riderId: "u3", status: "accepted", note: "", late: false });

   await Notification.create([
      { _id: "n1", userId: "u3", type: "accepted", title: "Request accepted", text: "Ahmed accepted your request.", link: "/rider/rides", read: false, date: "2026-11-29" },
      { _id: "n2", userId: "u1", type: "info", title: "Welcome", text: "Welcome to UniRide.", link: "", read: false, date: "2026-11-28" }
   ]);

   await User.updateOne({ _id: "u5" }, { verifyToken: "expired-demo", verifySentAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) });

   const empty = ["ratings", "reports", "creditApprovals", "auditLog", "alerts"];
   for (let i = 0; i < empty.length; i++) {
      await mongoose.connection.collection(empty[i]).deleteMany({});
   }

   await seedAdmin();

   console.log("Sample data loaded: " + sampleData.users.length + " users, " + sampleData.trips.length + " trips, " + sampleData.bookings.length + " bookings, " + sampleData.credits.length + " credits.");
   await mongoose.disconnect();
}

seed().catch(error => {
   console.error("Seeding failed: " + error.message);
   process.exit(1);
});
