const mongoose = require("mongoose");
const User = require("../../models/User");
const Report = require("../../models/Report");
const AuditLog = require("../../models/AuditLog");
const { createNotification } = require("../../utils/notify");
const { writeAudit } = require("../../utils/audit");
const { recordRelease } = require("../../utils/riderBookings");
const tools = require("../../utils/adminTools");

const PAGE_SIZE = 10;
const states = ["open", "full", "awaiting", "completed", "cancelled", "removed", "expired"];

// Same list as src/admin/AdminTripDetails.js
const removeReasons = [
   "Requests money or payment",
   "Misleading or unsafe trip details",
   "Duplicate or spam posting",
   "Inappropriate content",
   "Other rule violation"
];

// GET /api/admin/trips?status=&from=&to=&route=&driver=&page= (WF-53, FR-A3 steps 1–2)
async function listTrips(req, res) {
   const status = tools.text(req.query.status) || "all";
   const from = tools.text(req.query.from);
   const to = tools.text(req.query.to);
   const route = tools.text(req.query.route);
   const driver = tools.text(req.query.driver);
   const page = req.query.page === undefined ? 1 : Number(req.query.page);

   if (status !== "all" && !states.includes(status)) {
      return res.status(400).json({ error: "Status must be all or one of: " + states.join(", ") + "." });
   }
   if ((from !== "" && !tools.DAY_FORMAT.test(from)) || (to !== "" && !tools.DAY_FORMAT.test(to))) {
      return res.status(400).json({ error: "Dates must look like 2026-11-15." });
   }
   if (from !== "" && to !== "" && to <= from) {
      return res.status(400).json({ error: "End date must be after the start date." });
   }
   if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: "Page must be a whole number from 1." });
   }
   if (route.length > 100 || driver.length > 100) {
      return res.status(400).json({ error: "Search must be 100 characters or fewer." });
   }

   const now = new Date();
   const parts = [];
   if (status !== "all") {
      parts.push(tools.stateFilter(status, now));
   }
   if (from !== "") {
      parts.push({ departure: { $gte: from } });
   }
   if (to !== "") {
      parts.push({ departure: { $lte: to + "T23:59" } });
   }
   if (route !== "") {
      const pattern = new RegExp(tools.escapeRegex(route), "i");
      parts.push({ $or: [{ origin: pattern }, { destination: pattern }, { pickup: pattern }] });
   }
   if (driver !== "") {
      const drivers = await User.find({ name: new RegExp(tools.escapeRegex(driver), "i") }, { _id: 1 });
      parts.push({ driverId: { $in: drivers.map(d => d._id) } });
   }
   const filter = parts.length > 0 ? { $and: parts } : {};

   const trips = tools.db().collection("trips");
   const [total, list] = await Promise.all([
      trips.countDocuments(filter),
      trips.find(filter).sort({ departure: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).toArray()
   ]);

   const ids = list.map(t => t._id);
   const [names, reportRows] = await Promise.all([
      tools.namesById(list.map(t => t.driverId)),
      Report.aggregate([{ $match: { tripId: { $in: ids } } }, { $group: { _id: "$tripId", count: { $sum: 1 } } }])
   ]);
   const reportCounts = {};
   reportRows.forEach(r => {
      reportCounts[r._id] = r.count;
   });

   res.json({
      trips: list.map(t => ({
         id: t._id,
         departure: t.departure,
         origin: t.origin,
         destination: t.destination,
         seats: t.seats,
         seatsLeft: t.seatsLeft,
         driverId: t.driverId,
         driverName: names[t.driverId] || "Deleted user",
         state: tools.tripState(t, now),
         reports: reportCounts[t._id] || 0
      })),
      total: total,
      page: page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
      pageSize: PAGE_SIZE
   });
}

// GET /api/admin/trips/:id (WF-53a). Every trip an admin opens is written to the audit log (FR-A3 step 4).
async function getTrip(req, res) {
   const db = tools.db();
   const trip = await db.collection("trips").findOne({ _id: req.params.id });
   if (!trip) {
      return res.status(404).json({ error: "This trip was not found." });
   }

   // React runs effects twice in development, so reuse an entry this admin wrote in the last 10 seconds
   const since = new Date(Date.now() - 10000).toISOString();
   let entry = await AuditLog.findOne({ action: "Opened trip", targetId: trip._id, adminId: req.user._id, date: { $gte: since } });
   if (!entry) {
      entry = await writeAudit(req.user._id, "Opened trip", "trip", trip._id, "");
   }

   const [bookings, reports] = await Promise.all([
      db.collection("bookings").find({ tripId: trip._id }).toArray(),
      Report.find({ tripId: trip._id }).sort({ date: -1 })
   ]);

   const notes = trip.adminNotes || [];
   const names = await tools.namesById([
      trip.driverId,
      entry.adminId,
      trip.removal ? trip.removal.adminId : null,
      ...bookings.map(b => b.riderId),
      ...reports.map(r => r.reporterId),
      ...notes.map(n => n.adminId)
   ]);

   res.json({
      trip: {
         id: trip._id,
         driverId: trip.driverId,
         driverName: names[trip.driverId] || "Deleted user",
         origin: trip.origin,
         destination: trip.destination,
         pickup: trip.pickup,
         departure: trip.departure,
         seats: trip.seats,
         seatsLeft: trip.seatsLeft,
         note: trip.note || "",
         state: tools.tripState(trip, new Date()),
         removal: trip.removal ? { ...trip.removal, adminName: names[trip.removal.adminId] || "" } : null,
         adminNotes: notes.map(n => ({ ...n, adminName: names[n.adminId] || "" }))
      },
      bookings: bookings.map(b => ({ id: b._id, riderId: b.riderId, riderName: names[b.riderId] || "Deleted user", status: b.status, note: b.note || "" })),
      reports: reports.map(r => ({ id: r._id, category: r.category, details: r.details, reporterName: names[r.reporterId] || "Deleted user" })),
      viewEntry: { id: entry._id, adminName: names[entry.adminId] || "", date: entry.date }
   });
}

// PATCH /api/admin/trips/:id/remove  { reason, note } (WF-54, FR-A4 steps 3–5)
async function removeTrip(req, res) {
   const body = req.body || {};
   const reason = tools.text(body.reason);
   const note = tools.text(body.note);

   const fields = {};
   if (!removeReasons.includes(reason)) {
      fields.reason = "Choose a reason for removing this trip.";
   }
   if (note.length > 500) {
      fields.note = "Note must be 500 characters or fewer.";
   }
   if (Object.keys(fields).length > 0) {
      return tools.sendFieldErrors(res, fields);
   }

   const db = tools.db();
   const trip = await db.collection("trips").findOne({ _id: req.params.id });
   if (!trip) {
      return res.status(404).json({ error: "This trip was not found." });
   }
   const state = tools.tripState(trip, new Date());
   if (state === "completed") {
      return res.status(409).json({ error: "Completed trips can't be removed, only annotated." });
   }
   if (state !== "open" && state !== "full" && state !== "awaiting") {
      return res.status(409).json({ error: "This trip is " + state + ". There is nothing to remove." });
   }

   // One transaction, same steps as the driver's own cancel: remove the trip, cancel every request,
   // and write a "released" entry in each rider's credit history.
   const removal = { adminId: req.user._id, reason: reason, note: note, auditId: "" };
   const stamp = new Date();
   const affected = await mongoose.connection.transaction(async session => {
      // Only changes the trip if it is still live, so two admins can't remove it twice
      const result = await db.collection("trips").updateOne(
         { _id: trip._id, status: { $in: ["open", "full"] } },
         { $set: { status: "removed", seatsLeft: trip.seats, removal: removal, cancelledAt: stamp.toISOString(), cancelReason: reason },
           $inc: { riderBookingRevision: 1 } },
         { session }
      );
      if (result.modifiedCount === 0) {
         throw tools.httpError(409, "This trip was already changed by someone else. Reload the page.");
      }

      const bookings = await db.collection("bookings").find({ tripId: trip._id, status: { $in: ["pending", "accepted"] } }, { session }).toArray();
      await db.collection("bookings").updateMany(
         { _id: { $in: bookings.map(b => b._id) } },
         { $set: { status: "cancelled", cancelledBy: "admin", cancelledAt: stamp } },
         { session }
      );
      for (const b of bookings) {
         await recordRelease(b, trip, "Trip removed by UniRide", session);
      }
      return bookings;
   });

   // Notifications after the commit
   const message = "Removed by an administrator. Reason: " + reason + (note ? " — " + note : "");
   const when = trip.departure.replace("T", " ");
   for (const b of affected) {
      await createNotification(b.riderId, "changed", "Trip removed",
         "The trip on " + when + " was removed. " + message + ". Your held credit is back in your balance.", "/rider");
   }
   await createNotification(trip.driverId, "changed", "Trip removed", "Your trip on " + when + " was removed. " + message + ".", "/driver/trips");

   const entry = await writeAudit(req.user._id, "Removed trip", "trip", trip._id, reason);
   await db.collection("trips").updateOne({ _id: trip._id }, { $set: { "removal.auditId": entry._id } });

   res.json({
      message: "Trip removed. Driver and " + affected.length + (affected.length === 1 ? " rider" : " riders") +
         " notified; held credits released; audit entry " + entry._id + " written.",
      auditId: entry._id
   });
}

// POST /api/admin/trips/:id/notes  { text } (WF-54b): completed trips can only be annotated
async function annotateTrip(req, res) {
   const note = tools.text((req.body || {}).text);
   if (note === "") {
      return tools.sendFieldErrors(res, { text: "Write an annotation first." });
   }
   if (note.length > 500) {
      return tools.sendFieldErrors(res, { text: "Annotation must be 500 characters or fewer." });
   }

   const db = tools.db();
   const trip = await db.collection("trips").findOne({ _id: req.params.id });
   if (!trip) {
      return res.status(404).json({ error: "This trip was not found." });
   }
   if (trip.status !== "completed") {
      return res.status(409).json({ error: "Only completed trips can be annotated." });
   }

   const entry = { adminId: req.user._id, text: note, date: new Date().toISOString() };
   await db.collection("trips").updateOne({ _id: trip._id }, { $push: { adminNotes: entry } });
   const audit = await writeAudit(req.user._id, "Annotated trip", "trip", trip._id, note);

   res.status(201).json({ note: { ...entry, adminName: req.user.name }, message: "Annotation saved.", auditId: audit._id });
}

module.exports = { listTrips, getTrip, removeTrip, annotateTrip };
