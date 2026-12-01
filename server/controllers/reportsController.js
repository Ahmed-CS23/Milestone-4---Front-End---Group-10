const mongoose = require("mongoose");
const User = require("../models/User");
const today = require("../utils/today");

const categories = [
   "Unsafe driving",
   "Did not show up or was very late",
   "Harassment or inappropriate behaviour",
   "Asked for money or payment",
   "Other"
];

async function wasOnTrip(trip, userId) {
   if (trip.driverId === userId) {
      return true;
   }
   const booking = await mongoose.connection.collection("bookings").findOne({ tripId: trip._id, riderId: userId });
   return booking !== null;
}

async function createReport(req, res) {
   const body = req.body || {};
   const subjectId = typeof body.subjectId === "string" ? body.subjectId : "";
   const tripId = typeof body.tripId === "string" && body.tripId !== "" ? body.tripId : null;
   const category = typeof body.category === "string" ? body.category : "";
   const details = typeof body.details === "string" ? body.details.trim() : "";
   const reports = mongoose.connection.collection("reports");

   const fields = {};
   if (subjectId === "") {
      fields.subjectId = "Choose who you are reporting.";
   }
   if (!categories.includes(category)) {
      fields.category = "Choose what happened.";
   }
   if (details.length < 10 || details.length > 500) {
      fields.details = "Describe what happened in 10–500 characters (" + details.length + "/500).";
   }
   if (Object.keys(fields).length > 0) {
      return res.status(400).json({ error: "Report not submitted", fields: fields });
   }

   const subject = await User.findOne({ _id: subjectId, role: "user" });
   if (!subject) {
      return res.status(404).json({ error: "User not found." });
   }
   if (subject._id === req.user._id) {
      return res.status(400).json({ error: "You can’t report yourself." });
   }

   if (tripId) {
      const trip = await mongoose.connection.collection("trips").findOne({ _id: tripId });
      if (!trip) {
         return res.status(404).json({ error: "Trip not found." });
      }
      if (!(await wasOnTrip(trip, req.user._id)) || !(await wasOnTrip(trip, subject._id))) {
         return res.status(403).json({ error: "You can only link a trip that you and this user were both on." });
      }
   }

   const duplicate = await reports.findOne({
      reporterId: req.user._id,
      subjectId: subject._id,
      tripId: tripId,
      status: { $in: ["open", "investigating"] }
   });
   if (duplicate) {
      return res.status(409).json({ error: "You already have an open report about this user" + (tripId ? " for this trip" : "") + ". An administrator will review it." });
   }

   let number = 1001 + (await reports.countDocuments());
   while (await reports.findOne({ _id: "R-" + number })) {
      number = number + 1;
   }

   const report = {
      _id: "R-" + number,
      reporterId: req.user._id,
      subjectId: subject._id,
      tripId: tripId,
      category: category,
      details: details,
      status: "open",
      outcome: "",
      note: "",
      date: today()
   };
   await reports.insertOne(report);

   res.status(201).json({ report: { id: report._id, subjectId: report.subjectId, tripId: report.tripId, category: report.category, status: report.status, date: report.date } });
}

module.exports = { createReport };
