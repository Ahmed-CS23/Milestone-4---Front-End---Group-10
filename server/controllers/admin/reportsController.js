const User = require("../../models/User");
const Report = require("../../models/Report");
const { createNotification } = require("../../utils/notify");
const { writeAudit } = require("../../utils/audit");
const tools = require("../../utils/adminTools");

// Outcomes decided on this page (FR-A5 step 3, assumption A-23). "Suspend" goes through the suspend route.
const outcomes = { dismiss: "Dismiss", warn: "Warn", escalate: "Escalate" };

const tabs = {
   open: { $in: ["open", "investigating"] },
   escalated: "escalated",
   closed: "closed"
};

// Users and trips for a list of reports, so names and roles can be shown without one query per row
async function loadPeople(reports) {
   const userIds = [];
   reports.forEach(r => userIds.push(r.reporterId, r.subjectId, r.closedBy));
   const tripIds = reports.map(r => r.tripId).filter(Boolean);
   const [users, trips] = await Promise.all([
      User.find({ _id: { $in: userIds.filter(Boolean) } }, { name: 1, role: 1, vehicleStatus: 1 }),
      tools.db().collection("trips").find({ _id: { $in: tripIds } }).toArray()
   ]);
   return { users: users, trips: trips };
}

function describe(report, people) {
   const reporter = people.users.find(u => u._id === report.reporterId);
   const subject = people.users.find(u => u._id === report.subjectId);
   const trip = people.trips.find(t => t._id === report.tripId);
   return {
      ...report.toJSON(),
      reporterName: reporter ? reporter.name : "Deleted user",
      reporterRole: tools.roleText(reporter, trip),
      subjectName: subject ? subject.name : "Deleted user",
      subjectRole: tools.roleText(subject, trip)
   };
}

// GET /api/admin/reports?status=open|escalated|closed : newest first
async function listReports(req, res) {
   const status = tools.text(req.query.status) || "all";
   if (status !== "all" && !tabs[status]) {
      return res.status(400).json({ error: "Status must be all, open, escalated or closed." });
   }

   const reports = await Report.find(status === "all" ? {} : { status: tabs[status] }).sort({ date: -1 });
   const people = await loadPeople(reports);
   res.json({ reports: reports.map(r => describe(r, people)) });
}

// GET /api/admin/reports/:id (WF-55a): the report, its trip and both parties' histories
async function getReport(req, res) {
   const report = await Report.findById(req.params.id);
   if (!report) {
      return res.status(404).json({ error: "This report was not found." });
   }

   const db = tools.db();
   const people = await loadPeople([report]);
   const trip = people.trips[0] || null;

   const [ratings, subjectCompleted, lateCancels, earlier, filed, travelled] = await Promise.all([
      tools.ratingsById([report.subjectId, report.reporterId]),
      tools.completedCount(report.subjectId),
      db.collection("bookings").countDocuments({ riderId: report.subjectId, late: true }),
      Report.find({ subjectId: report.subjectId, _id: { $ne: report._id } }).sort({ date: -1 }),
      Report.find({ reporterId: report.reporterId }, { outcome: 1 }),
      trip ? db.collection("bookings").countDocuments({ tripId: trip._id, status: "completed" }) : 0
   ]);

   const closer = people.users.find(u => u._id === report.closedBy);

   res.json({
      report: { ...describe(report, people), closedByName: closer ? closer.name : "" },
      // An administrator may not act on a report they are part of (FR-A5 step 4)
      isParty: report.reporterId === req.user._id || report.subjectId === req.user._id,
      trip: trip ? {
         id: trip._id,
         origin: trip.origin,
         destination: trip.destination,
         departure: trip.departure,
         state: tools.tripState(trip, new Date()),
         travelled: travelled
      } : null,
      subject: {
         rating: ratings[report.subjectId] || null,
         completedTrips: subjectCompleted,
         lateCancellations: lateCancels,
         earlierReports: earlier.map(r => ({ id: r._id, status: r.status, outcome: r.outcome, date: r.date }))
      },
      reporter: {
         rating: ratings[report.reporterId] || null,
         reportsFiled: filed.length,
         upheld: filed.filter(r => r.outcome === "Warn" || r.outcome === "Suspend").length
      }
   });
}

// PATCH /api/admin/reports/:id  { outcome: "dismiss" | "warn" | "escalate", note } (FR-A5 steps 4–5)
async function decideReport(req, res) {
   const body = req.body || {};
   const outcome = tools.text(body.outcome);
   const note = tools.text(body.note);

   const fields = {};
   if (outcome === "suspend") {
      fields.outcome = "To suspend, use PATCH /api/admin/users/:id/suspend with this reportId.";
   }
   else if (!outcomes[outcome]) {
      fields.outcome = "Choose an outcome.";
   }
   const noteError = tools.checkReason(note, "An outcome note is required.");
   if (noteError) {
      fields.note = noteError;
   }
   if (Object.keys(fields).length > 0) {
      return tools.sendFieldErrors(res, fields);
   }

   const report = await Report.findById(req.params.id);
   if (!report) {
      return res.status(404).json({ error: "This report was not found." });
   }
   if (report.reporterId === req.user._id || report.subjectId === req.user._id) {
      return res.status(403).json({ error: "You are part of this report, so you can't decide its outcome. Another administrator must review it." });
   }
   if (report.status === "closed") {
      return res.status(409).json({ error: "This report was already closed by another administrator." });
   }
   if (outcome === "escalate" && report.status === "escalated") {
      return res.status(409).json({ error: "This report is already escalated." });
   }

   const names = await tools.namesById([report.reporterId, report.subjectId]);
   const reporterName = names[report.reporterId] || "The reporter";
   const subjectName = names[report.subjectId] || "the subject";

   // Escalate moves the report to the Escalated queue instead of closing it (A-23)
   if (outcome === "escalate") {
      const saved = await Report.findOneAndUpdate(
         { _id: report._id, status: { $in: ["open", "investigating"] } },
         { $set: { status: "escalated", note: note } },
         { returnDocument: "after" }
      );
      if (!saved) {
         return res.status(409).json({ error: "This report was already changed by another administrator. Reload the page." });
      }
      const entry = await writeAudit(req.user._id, "Escalated report", "report", report._id, note);
      return res.json({ report: saved, message: report._id + " moved to the Escalated queue. Audit entry " + entry._id + " written.", auditId: entry._id });
   }

   // Dismiss or Warn: close the report and tell the people involved
   const saved = await Report.findOneAndUpdate(
      { _id: report._id, status: { $ne: "closed" } },
      { $set: { status: "closed", outcome: outcomes[outcome], note: note, closedBy: req.user._id } },
      { returnDocument: "after" }
   );
   if (!saved) {
      return res.status(409).json({ error: "This report was already closed by another administrator." });
   }

   await createNotification(report.reporterId, "report", "Report reviewed",
      "Your report " + report._id + " about " + subjectName + " was reviewed by an administrator.", "/account/notifications");
   let message = report._id + " closed — outcome: " + outcomes[outcome] + ". " + reporterName + " was told it was reviewed;";
   if (outcome === "warn") {
      await createNotification(report.subjectId, "report", "Warning from UniRide",
         "An administrator reviewed a report about you (" + report.category + "): " + note, "/account/notifications");
      message = message + " " + subjectName + " was notified of the warning.";
   }
   else {
      message = message + " no action against " + subjectName + ".";
   }
   const entry = await writeAudit(req.user._id, "Closed report: " + outcomes[outcome], "report", report._id, note);

   res.json({ report: saved, message: message + " Audit entry " + entry._id + " written.", auditId: entry._id });
}

module.exports = { listReports, getReport, decideReport };
