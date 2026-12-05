const mongoose = require("mongoose");
const User = require("../../models/User");
const Report = require("../../models/Report");
const { getBalance } = require("../../utils/credits");
const { recordRelease } = require("../../utils/riderBookings");
const { createNotification } = require("../../utils/notify");
const { writeAudit } = require("../../utils/audit");
const tools = require("../../utils/adminTools");

const statusFilters = {
   Active: { status: "active", verified: true },
   Suspended: { status: "suspended" },
   Unverified: { status: "active", verified: false }
};

const capabilityFilters = {
   Administrator: { role: "admin" },
   "Rider · Driver": { role: "user", vehicleStatus: "approved" },
   Rider: { role: "user", vehicleStatus: { $ne: "approved" } }
};

// "Sep 2026" from the starting-credit date, or "—"
function joinedText(date) {
   if (!date) {
      return "—";
   }
   const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
   return months[Number(date.substring(5, 7)) - 1] + " " + date.substring(0, 4);
}

async function joinedById(ids) {
   const rows = await tools.db().collection("credits").find({ userId: { $in: ids }, type: "starting" }).project({ userId: 1, date: 1 }).toArray();
   const result = {};
   rows.forEach(c => {
      result[c.userId] = joinedText(c.date);
   });
   return result;
}

// GET /api/admin/users?search=&status=&capability= (WF-56, FR-A6 step 1)
async function listUsers(req, res) {
   const search = tools.text(req.query.search);
   const status = tools.text(req.query.status) || "all";
   const capability = tools.text(req.query.capability) || "all";

   if (status !== "all" && !statusFilters[status]) {
      return res.status(400).json({ error: "Status must be all, Active, Suspended or Unverified." });
   }
   if (capability !== "all" && !capabilityFilters[capability]) {
      return res.status(400).json({ error: "Capability must be all, Rider, Rider · Driver or Administrator." });
   }
   if (search.length > 100) {
      return res.status(400).json({ error: "Search must be 100 characters or fewer." });
   }

   const parts = [];
   if (search !== "") {
      const pattern = new RegExp(tools.escapeRegex(search), "i");
      parts.push({ $or: [{ name: pattern }, { email: pattern }] });
   }
   if (status !== "all") {
      parts.push(statusFilters[status]);
   }
   if (capability !== "all") {
      parts.push(capabilityFilters[capability]);
   }

   const users = await User.find(parts.length > 0 ? { $and: parts } : {}).sort({ name: 1 });
   const ids = users.map(u => u._id);
   const [ratings, joined] = await Promise.all([tools.ratingsById(ids), joinedById(ids)]);

   res.json({
      users: users.map(u => ({
         ...u.toJSON(),
         statusText: tools.userStatus(u),
         capability: tools.capabilityText(u),
         rating: ratings[u._id] ? ratings[u._id].rating : null,
         joined: joined[u._id] || "—"
      }))
   });
}

// Everything a suspension would cancel (FR-A6 step 4). Pass a session to read inside a transaction.
async function suspensionImpact(userId, session) {
   const db = tools.db();
   const now = tools.localStamp(new Date());
   const live = { $in: ["open", "full"] };

   const upcomingTrips = await db.collection("trips").find({ driverId: userId, status: live, departure: { $gt: now } }, { session }).toArray();
   const tripBookings = await db.collection("bookings").find({
      tripId: { $in: upcomingTrips.map(t => t._id) },
      status: { $in: ["pending", "accepted"] }
   }, { session }).toArray();

   const myBookings = await db.collection("bookings").find({ riderId: userId, status: { $in: ["pending", "accepted"] } }, { session }).toArray();
   const bookedTrips = await db.collection("trips").find({
      _id: { $in: myBookings.map(b => b.tripId) },
      status: live,
      departure: { $gt: now }
   }, { session }).toArray();
   const upcomingBookings = myBookings.filter(b => bookedTrips.some(t => t._id === b.tripId));

   // The user, riders on their trips, and drivers of their bookings
   const notified = new Set([userId]);
   tripBookings.forEach(b => notified.add(b.riderId));
   bookedTrips.forEach(t => notified.add(t.driverId));

   return { upcomingTrips, tripBookings, upcomingBookings, bookedTrips, notified };
}

// GET /api/admin/users/:id (WF-56a)
async function getUser(req, res) {
   const user = await User.findById(req.params.id);
   if (!user) {
      return res.status(404).json({ error: "This user was not found." });
   }

   const db = tools.db();
   const [impact, ratings, completed, lateCancels, reports, credits, starting, cancelledTrips, cancelledBookings] = await Promise.all([
      suspensionImpact(user._id),
      tools.ratingsById([user._id]),
      tools.completedCount(user._id),
      db.collection("bookings").countDocuments({ riderId: user._id, late: true }),
      Report.find({ subjectId: user._id }).sort({ date: -1 }),
      getBalance(user._id),
      db.collection("credits").findOne({ userId: user._id, type: "starting" }),
      db.collection("trips").countDocuments({ driverId: user._id, status: "cancelled", cancelledBy: "admin" }),
      db.collection("bookings").countDocuments({ riderId: user._id, status: "cancelled", cancelledBy: "admin" })
   ]);

   let suspendedBy = "";
   if (user.status === "suspended" && user.suspension && user.suspension.adminId) {
      const names = await tools.namesById([user.suspension.adminId]);
      suspendedBy = names[user.suspension.adminId] || "";
   }

   res.json({
      user: user,
      statusText: tools.userStatus(user),
      capability: tools.capabilityText(user),
      joined: joinedText(starting ? starting.date : null),
      suspendedBy: suspendedBy,
      activity: {
         rating: ratings[user._id] ? ratings[user._id].rating : null,
         ratingCount: ratings[user._id] ? ratings[user._id].count : 0,
         completedTrips: completed,
         upcomingTrips: impact.upcomingTrips.length,
         ridersBooked: impact.tripBookings.filter(b => b.status === "accepted").length,
         upcomingBookings: impact.upcomingBookings.length,
         cancelledTrips: cancelledTrips,
         cancelledBookings: cancelledBookings,
         lateCancellations: lateCancels
      },
      impact: {
         trips: impact.upcomingTrips.length,
         tripRequests: impact.tripBookings.length,
         bookings: impact.upcomingBookings.length,
         people: impact.notified.size
      },
      reports: reports.map(r => ({ id: r._id, category: r.category, status: r.status, outcome: r.outcome })),
      credits: credits
   });
}

// "until Sun 22 Nov" or " until reactivated"
function untilText(until) {
   if (!until) {
      return " until reactivated";
   }
   const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
   const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
   const date = new Date(until + "T12:00");
   return " until " + days[date.getDay()] + " " + date.getDate() + " " + months[date.getMonth()];
}

function plural(n, one, many) {
   return n + " " + (n === 1 ? one : many);
}

// PATCH /api/admin/users/:id/suspend  { reason, duration: "7" | "30" | "term" | "manual", reportId? } (FR-A6 steps 2–4)
async function suspendUser(req, res) {
   const body = req.body || {};
   const reason = tools.text(body.reason);
   const duration = tools.text(body.duration);
   const reportId = tools.text(body.reportId);
   const durations = { "7": tools.dayFromToday(7), "30": tools.dayFromToday(30), term: tools.TERM_END, manual: "" };

   const fields = {};
   const reasonError = tools.checkReason(reason, "A reason is required.");
   if (reasonError) {
      fields.reason = reasonError;
   }
   if (!Object.prototype.hasOwnProperty.call(durations, duration)) {
      fields.duration = "Choose a duration.";
   }
   if (Object.keys(fields).length > 0) {
      return tools.sendFieldErrors(res, fields);
   }

   const user = await User.findById(req.params.id);
   if (!user) {
      return res.status(404).json({ error: "This user was not found." });
   }
   if (user.role === "admin") {
      return res.status(403).json({ error: "Administrator accounts can't be suspended or reactivated from this console." });
   }
   if (user.status === "suspended") {
      return res.status(409).json({ error: "This account is already suspended." });
   }

   // Coming from a report with outcome "Suspend": check the report before changing anything
   let report = null;
   if (reportId !== "") {
      report = await Report.findById(reportId);
      if (!report || report.subjectId !== user._id) {
         return res.status(404).json({ error: "Report " + reportId + " about this user was not found." });
      }
      if (report.reporterId === req.user._id || report.subjectId === req.user._id) {
         return res.status(403).json({ error: "You are part of this report, so you can't decide its outcome." });
      }
      if (report.status === "closed") {
         return res.status(409).json({ error: "This report was already closed by another administrator." });
      }
   }

   const until = durations[duration];
   const suspension = { reason: reason, until: until, adminId: req.user._id, date: new Date().toISOString() };

   // One transaction: suspend, cancel trips and bookings, release held credits, close the report.
   // If any step fails, nothing changes.
   const stamp = new Date();
   const { saved, impact, closed } = await mongoose.connection.transaction(async session => {
      const db = tools.db();

      // Only works if still active, so two admins can't suspend twice
      const saved = await User.findOneAndUpdate(
         { _id: user._id, status: "active" },
         { $set: { status: "suspended", suspension: suspension } },
         { returnDocument: "after", session }
      );
      if (!saved) {
         throw tools.httpError(409, "This account is already suspended.");
      }

      const impact = await suspensionImpact(user._id, session);
      const cancelBooking = { $set: { status: "cancelled", cancelledBy: "admin", cancelledAt: stamp } };

      // Their upcoming trips, and every request on them (same steps as the driver's own cancel)
      await db.collection("trips").updateMany(
         { _id: { $in: impact.upcomingTrips.map(t => t._id) } },
         { $set: { status: "cancelled", cancelledBy: "admin", cancelledAt: stamp.toISOString(), cancelReason: "Account suspended" },
           $inc: { riderBookingRevision: 1 } },
         { session }
      );
      await db.collection("bookings").updateMany({ _id: { $in: impact.tripBookings.map(b => b._id) } }, cancelBooking, { session });
      for (const b of impact.tripBookings) {
         const trip = impact.upcomingTrips.find(t => t._id === b.tripId);
         await recordRelease(b, trip, "Trip cancelled by UniRide", session);
      }

      // Their upcoming bookings as a rider. Accepted seats go back to the driver.
      await db.collection("bookings").updateMany({ _id: { $in: impact.upcomingBookings.map(b => b._id) } }, cancelBooking, { session });
      for (const b of impact.upcomingBookings) {
         const trip = impact.bookedTrips.find(t => t._id === b.tripId);
         const seat = b.status === "accepted" ? { seatsLeft: 1 } : {};
         await db.collection("trips").updateOne({ _id: trip._id }, { $inc: { ...seat, riderBookingRevision: 1 } }, { session });
         if (b.status === "accepted") {
            await db.collection("trips").updateOne({ _id: trip._id, status: "full" }, { $set: { status: "open" } }, { session });
         }
         await recordRelease(b, trip, "Booking cancelled by UniRide", session);
      }

      // The report closes now with outcome "Suspend" (FR-A5 step 5)
      let closed = null;
      if (report) {
         closed = await Report.findOneAndUpdate(
            { _id: report._id, status: { $ne: "closed" } },
            { $set: { status: "closed", outcome: "Suspend", note: reason, closedBy: req.user._id } },
            { returnDocument: "after", session }
         );
      }
      return { saved, impact, closed };
   });

   // Notifications after the commit, so nobody is told about a change that was rolled back
   for (const b of impact.tripBookings) {
      await createNotification(b.riderId, "changed", "Trip cancelled",
         "Your trip with " + user.name + " was cancelled by UniRide. Your held credit is back in your balance.", "/rider/rides");
   }
   for (const b of impact.upcomingBookings) {
      const trip = impact.bookedTrips.find(t => t._id === b.tripId);
      await createNotification(trip.driverId, "changed", "Booking cancelled",
         user.name + "'s seat on your trip " + trip.departure.replace("T", " ") + " was cancelled by UniRide.", "/driver/trips/" + trip._id);
   }

   const untilLabel = untilText(until);
   await createNotification(user._id, "report", "Account suspended",
      "Your account is suspended" + untilLabel + ". Reason: " + reason, "/account");
   const entry = await writeAudit(req.user._id, "Suspended account" + untilLabel, "user", user._id, reason);

   let message = user.name + " suspended" + untilLabel + ". " +
      plural(impact.upcomingTrips.length, "trip", "trips") + " and " + plural(impact.upcomingBookings.length, "booking", "bookings") +
      " cancelled; held credits released; " + plural(impact.notified.size, "person", "people") +
      " notified; audit entry " + entry._id + " written.";

   if (closed) {
      await createNotification(report.reporterId, "report", "Report reviewed",
         "Your report " + report._id + " about " + user.name + " was reviewed by an administrator.", "/account/notifications");
      await writeAudit(req.user._id, "Closed report: Suspend", "report", report._id, reason);
      message = message + " " + report._id + " closed.";
   }

   res.json({ user: saved, message: message, auditId: entry._id });
}

// PATCH /api/admin/users/:id/reactivate  { reason } (FR-A6 step 5). Cancelled trips and bookings are not restored.
async function reactivateUser(req, res) {
   const reason = tools.text((req.body || {}).reason);
   const reasonError = tools.checkReason(reason, "A reason is required.");
   if (reasonError) {
      return tools.sendFieldErrors(res, { reason: reasonError });
   }

   const user = await User.findById(req.params.id);
   if (!user) {
      return res.status(404).json({ error: "This user was not found." });
   }
   if (user.role === "admin") {
      return res.status(403).json({ error: "Administrator accounts can't be suspended or reactivated from this console." });
   }

   const saved = await User.findOneAndUpdate(
      { _id: user._id, status: "suspended" },
      { $set: { status: "active", suspension: null } },
      { returnDocument: "after" }
   );
   if (!saved) {
      return res.status(409).json({ error: "This account is already active." });
   }

   await createNotification(user._id, "accepted", "Account reactivated", "Your UniRide account is active again.", "/account");
   const entry = await writeAudit(req.user._id, "Reactivated account", "user", user._id, reason);

   res.json({ user: saved, message: "Account reactivated. " + user.name + " was notified; audit entry " + entry._id + " written.", auditId: entry._id });
}

module.exports = { listUsers, getUser, suspendUser, reactivateUser };
