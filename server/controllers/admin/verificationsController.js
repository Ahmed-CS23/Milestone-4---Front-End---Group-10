const User = require("../../models/User");
const AuditLog = require("../../models/AuditLog");
const { createNotification } = require("../../utils/notify");
const { writeAudit } = require("../../utils/audit");
const tools = require("../../utils/adminTools");

// Rejection reasons (assumption A-28). Same list as src/admin/VerificationReview.js
const rejectReasons = [
   "Plate does not match the vehicle",
   "Vehicle details incomplete",
   "Capacity not plausible",
   "Other"
];

// "4821RKA" → "4821 RKA"
function formatPlate(plate) {
   return plate.substring(0, plate.length - 3) + " " + plate.substring(plate.length - 3);
}

// A verified account that already uses this plate, or null (FR-A2 step 3)
function findPlateOwner(user) {
   return User.findOne({ _id: { $ne: user._id }, vehicleStatus: "approved", "vehicle.plate": user.vehicle.plate }, { name: 1 });
}

// GET /api/admin/verifications : every submitted vehicle, oldest first (WF-52)
async function listVerifications(req, res) {
   const users = await User.find({ role: "user", vehicle: { $ne: null } }).sort({ vehicleSubmittedAt: 1 });
   res.json({ users: users });
}

// GET /api/admin/verifications/:userId (WF-52a)
async function getVerification(req, res) {
   const user = await User.findOne({ _id: req.params.userId, role: "user" });
   if (!user || !user.vehicle) {
      return res.status(404).json({ error: "This submission was not found." });
   }

   const [plateOwner, starting, rejections] = await Promise.all([
      findPlateOwner(user),
      tools.db().collection("credits").findOne({ userId: user._id, type: "starting" }),
      AuditLog.countDocuments({ action: "Rejected vehicle", targetId: user._id })
   ]);

   res.json({
      user: user,
      plateOwner: plateOwner ? { id: plateOwner._id, name: plateOwner.name } : null,
      startingCredits: starting ? { amount: starting.amount, date: starting.date } : null,
      previousRejections: rejections
   });
}

// PATCH /api/admin/verifications/:userId  { decision: "approve" | "reject", reason, note } (FR-A2)
async function decideVerification(req, res) {
   const body = req.body || {};
   const decision = tools.text(body.decision);
   const reason = tools.text(body.reason);
   const note = tools.text(body.note);

   if (decision !== "approve" && decision !== "reject") {
      return res.status(400).json({ error: "Decision must be \"approve\" or \"reject\"." });
   }
   if (decision === "reject") {
      const fields = {};
      if (!rejectReasons.includes(reason)) {
         fields.reason = "A reason is required to reject.";
      }
      if (note.length > 500) {
         fields.note = "Note must be 500 characters or fewer.";
      }
      if (Object.keys(fields).length > 0) {
         return tools.sendFieldErrors(res, fields);
      }
   }

   const user = await User.findOne({ _id: req.params.userId, role: "user" });
   if (!user || !user.vehicle) {
      return res.status(404).json({ error: "This submission was not found." });
   }
   if (user.vehicleStatus !== "pending") {
      return res.status(409).json({ error: "This submission is no longer pending." });
   }

   const plate = formatPlate(user.vehicle.plate);
   const vehicleName = user.vehicle.make + " " + user.vehicle.model;
   let update;
   let auditAction;
   let auditDetails;

   if (decision === "approve") {
      const plateOwner = await findPlateOwner(user);
      if (plateOwner) {
         return res.status(409).json({ error: "Plate " + plate + " now belongs to a verified account (" + plateOwner.name + "). Reject this submission or ask the user to correct the plate." });
      }
      // Starting credits are NOT given again (A-03): they were given when the email was verified
      update = { vehicleStatus: "approved", rejectReason: "" };
      auditAction = "Approved vehicle";
      auditDetails = "Plate " + plate;
   }
   else {
      update = { vehicleStatus: "rejected", rejectReason: reason + (note ? " — " + note : "") };
      auditAction = "Rejected vehicle";
      auditDetails = update.rejectReason;
   }

   // Only changes the user if it is still pending, so two admins can't decide it twice
   const saved = await User.findOneAndUpdate({ _id: user._id, vehicleStatus: "pending" }, { $set: update }, { returnDocument: "after" });
   if (!saved) {
      return res.status(409).json({ error: "This submission is no longer pending." });
   }

   let message;
   if (decision === "approve") {
      await createNotification(user._id, "accepted", "Vehicle approved",
         "Your " + vehicleName + " was approved. You can now post trips.", "/driver");
      message = "Approved. " + user.name + " can now post trips and has been notified.";
   }
   else {
      // auth/Account.js shows rejectReason to the user with "Update and resubmit"
      await createNotification(user._id, "info", "Vehicle not approved",
         "Reason: " + update.rejectReason + ". Open Account, update your vehicle details and resubmit.", "/account");
      message = "Rejected. " + user.name + " was notified with the steps to resubmit.";
   }
   const entry = await writeAudit(req.user._id, auditAction, "user", user._id, auditDetails);

   res.json({ user: saved, message: message, auditId: entry._id });
}

module.exports = { listVerifications, getVerification, decideVerification };
