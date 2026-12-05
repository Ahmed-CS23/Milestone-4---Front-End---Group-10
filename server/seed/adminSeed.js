const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../models/User");
const Report = require("../models/Report");
const CreditApproval = require("../models/CreditApproval");
const AuditLog = require("../models/AuditLog");

// Sample data for the admin pages (same as the Milestone 4 demo data in src/admin/adminData.js).
// Runs at the end of seed.js, after the other collections are loaded.
async function seedAdmin() {
   const db = mongoose.connection;

   await Report.deleteMany({});
   await CreditApproval.deleteMany({});
   await AuditLog.deleteMany({});

   // A second administrator, needed for the second-approval flow (WF-58c)
   const users = [
      { _id: "a2", name: "Omar S.", email: "omar.admin@kfupm.edu.sa", password: "admin1234", role: "admin", verified: true, status: "active", vehicleStatus: "none", vehicle: null },
      // Vehicles waiting for review (WF-52)
      { _id: "u20", name: "Hamad S.", email: "s202267890@kfupm.edu.sa", password: "password123", role: "user", verified: true, status: "active", vehicleStatus: "pending", vehicle: { make: "Honda", model: "Accord", colour: "White", plate: "4410RDA", capacity: 4 }, vehicleSubmittedAt: "2026-11-03" },
      { _id: "u21", name: "Omar B.", email: "omar.b@kfupm.edu.sa", password: "password123", role: "user", verified: true, status: "active", vehicleStatus: "pending", vehicle: { make: "Nissan", model: "Sunny", colour: "Silver", plate: "5932RKA", capacity: 3 }, vehicleSubmittedAt: "2026-11-04" },
      { _id: "u22", name: "Turki A.", email: "s202198765@kfupm.edu.sa", password: "password123", role: "user", verified: true, status: "active", vehicleStatus: "rejected", rejectReason: "Vehicle details incomplete", vehicle: { make: "Kia", model: "Sportage", colour: "Black", plate: "7710KSD", capacity: 4 }, vehicleSubmittedAt: "2026-10-28" }
   ];
   for (let i = 0; i < users.length; i++) {
      const user = { ...users[i], schedule: [] };
      user.passwordHash = await bcrypt.hash(user.password, 10);
      delete user.password;
      await User.create(user);
   }
   await User.updateOne({ _id: "u4" }, { vehicleSubmittedAt: "2026-11-01" });

   await db.collection("credits").insertMany([
      { _id: "c20", userId: "u20", type: "starting", amount: 2, label: "Starting credits", date: "2026-09-28" },
      { _id: "c21", userId: "u21", type: "starting", amount: 2, label: "Starting credits", date: "2026-09-30" },
      { _id: "c22", userId: "u22", type: "starting", amount: 2, label: "Starting credits", date: "2026-09-30" }
   ]);

   // R-1004 was filed by Noura herself, so she can't decide it (conflict of interest, WF-55b)
   await Report.create([
      { _id: "R-1001", reporterId: "u3", subjectId: "u2", tripId: "t3", category: "Unsafe driving", details: "Drove too fast on the highway.", status: "open", date: "2026-11-06" },
      { _id: "R-1002", reporterId: "u1", subjectId: "u6", tripId: null, category: "Asked for money or payment", details: "Asked me to pay cash for the ride.", status: "escalated", date: "2026-11-02" },
      { _id: "R-1003", reporterId: "u1", subjectId: "u2", tripId: "t1", category: "Asked for money or payment", details: "The note asked for 10 SAR per seat.", status: "open", date: "2026-11-09" },
      { _id: "R-1004", reporterId: "a1", subjectId: "u1", tripId: "t3", category: "Harassment or inappropriate behaviour", details: "Filed for the driver by email: the rider sent offensive messages.", status: "open", date: "2026-11-07" },
      { _id: "R-1005", reporterId: "u2", subjectId: "u1", tripId: "t3", category: "Harassment or inappropriate behaviour", details: "The review Faisal left about me is abusive.", status: "open", date: "2026-11-08" }
   ]);

   // An abusive rating, flagged by report R-1005 (WF-57)
   await db.collection("ratings").insertOne({
      _id: "rt1", tripId: "t3", fromId: "u1", toId: "u2", stars: 1, review: "Useless, rude driver. Total idiot — avoid him.",
      date: "2026-11-06", flagged: true, flaggedBy: "R-1005", deleted: false
   });

   // Adjustments above 5 credits wait for a second administrator (FR-A7 step 3)
   await CreditApproval.create({ _id: "ca1", userId: "u3", amount: 6, reason: "Refund for three trips cancelled by the driver.", requestedBy: "a2", status: "pending", date: "2026-11-10" });

   console.log("Admin sample data loaded: 4 users, 5 reports, 1 flagged rating, 1 credit approval.");
}

module.exports = seedAdmin;
