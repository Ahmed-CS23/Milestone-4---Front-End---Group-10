const mongoose = require("mongoose");
const User = require("../../models/User");
const CreditApproval = require("../../models/CreditApproval");
const { addCredit, getBalance } = require("../../utils/credits");
const today = require("../../utils/today");
const { createNotification } = require("../../utils/notify");
const { writeAudit } = require("../../utils/audit");
const tools = require("../../utils/adminTools");

function signed(amount) {
   return (amount > 0 ? "+" : "") + amount;
}

// Writes the "Admin correction" entry the user sees in their credit history (FR-A7 step 5).
// Runs inside a transaction. It bumps riderBookingRevision on the user row, the same lock the
// rider booking code takes, so a seat request and an adjustment can't spend the same credit at once.
async function applyAdjustment(userId, amount, reason, requestedBy, approvedBy, session) {
   await tools.db().collection("users").updateOne({ _id: userId }, { $inc: { riderBookingRevision: 1 } }, { session });

   const summary = await getBalance(userId, session);
   if (summary.available + amount < 0) {
      throw tools.httpError(409, "This adjustment would take available credits below 0 (available: " + summary.available + "). Reject it or use a smaller amount.");
   }

   const credit = await addCredit(userId, "admin", amount, reason, { adminId: requestedBy, justification: reason, session });
   if (approvedBy) {
      // approvedBy is not a Credit schema field, so it is set directly. GET /admin/users/:id/credits reads it.
      await tools.db().collection("credits").updateOne({ _id: credit._id }, { $set: { approvedBy: approvedBy } }, { session });
   }
   return credit;
}

// Tell the user after the transaction has committed
function notifyAdjusted(userId, amount, reason) {
   return createNotification(userId, "info", "Credit balance corrected",
      signed(amount) + " credit(s) by an administrator: " + reason, "/rider/credits");
}

// GET /api/admin/users/:id/credits : balance and full history, newest first
async function getUserCredits(req, res) {
   const user = await User.findById(req.params.id);
   if (!user) {
      return res.status(404).json({ error: "This user was not found." });
   }

   const [summary, entries] = await Promise.all([
      getBalance(user._id),
      tools.db().collection("credits").find({ userId: user._id }).sort({ date: -1 }).toArray()
   ]);
   const names = await tools.namesById(entries.flatMap(c => [c.adminId, c.approvedBy]));

   res.json({
      user: { id: user._id, name: user.name, role: user.role },
      summary: summary,
      entries: entries.map(c => ({
         id: c._id,
         type: c.type,
         amount: c.amount,
         label: c.label,
         date: c.date,
         adminName: c.adminId ? names[c.adminId] || "" : "",
         approvedByName: c.approvedBy ? names[c.approvedBy] || "" : ""
      }))
   });
}

// GET /api/admin/credits : adjustments waiting for a second administrator (WF-58c)
async function listApprovals(req, res) {
   const approvals = await CreditApproval.find({ status: "pending" }).sort({ date: 1 });
   const names = await tools.namesById(approvals.flatMap(a => [a.userId, a.requestedBy]));

   res.json({
      approvals: approvals.map(a => ({
         ...a.toJSON(),
         userName: names[a.userId] || "Deleted user",
         requestedByName: names[a.requestedBy] || "Deleted user",
         mine: a.requestedBy === req.user._id
      }))
   });
}

// POST /api/admin/credits  { userId, amount, reason } (WF-58, FR-A7 steps 2–3)
async function requestAdjustment(req, res) {
   const body = req.body || {};
   const userId = tools.text(body.userId);
   const amount = body.amount;
   const reason = tools.text(body.reason);

   const fields = {};
   if (userId === "") {
      fields.userId = "Choose a user.";
   }
   if (!Number.isInteger(amount) || amount === 0) {
      fields.amount = "Enter a whole number other than 0.";
   }
   else if (Math.abs(amount) > 100) {
      fields.amount = "Adjustments must be between -100 and +100 credits.";
   }
   const reasonError = tools.checkReason(reason, "A justification is required.");
   if (reasonError) {
      fields.reason = reasonError;
   }
   if (Object.keys(fields).length > 0) {
      return tools.sendFieldErrors(res, fields);
   }

   const user = await User.findById(userId);
   if (!user) {
      return res.status(404).json({ error: "This user was not found." });
   }
   if (user.role === "admin") {
      return res.status(403).json({ error: "Administrator accounts don't have a credit balance." });
   }

   const summary = await getBalance(user._id);
   if (summary.available + amount < 0) {
      return tools.sendFieldErrors(res, { amount: "This would take available credits below 0 (available: " + summary.available + ")." });
   }

   // WF-58b: above the threshold it waits in Credit approvals
   if (Math.abs(amount) > tools.ADJUST_THRESHOLD) {
      const approval = await CreditApproval.create({
         userId: user._id,
         amount: amount,
         reason: reason,
         requestedBy: req.user._id,
         date: today()
      });
      const entry = await writeAudit(req.user._id, "Requested credit adjustment " + signed(amount), "credit", user._id, reason);
      return res.status(201).json({
         applied: false,
         approval: approval,
         message: "Submitted for approval. Another administrator must approve " + signed(amount) + " for " + user.name + " before it is applied.",
         auditId: entry._id
      });
   }

   // WF-58d: within the threshold it is applied now
   const credit = await mongoose.connection.transaction(session =>
      applyAdjustment(user._id, amount, reason, req.user._id, "", session)
   );
   await notifyAdjusted(user._id, amount, reason);
   const entry = await writeAudit(req.user._id, "Adjusted credits " + signed(amount), "credit", user._id, reason);
   res.status(201).json({
      applied: true,
      credit: credit.toJSON(),
      message: signed(amount) + (Math.abs(amount) === 1 ? " credit" : " credits") + " applied to " + user.name +
         "; credit-history entry “Admin correction” created with your name and justification.",
      auditId: entry._id
   });
}

// Shared checks for approve and reject
async function findPending(req, res) {
   const approval = await CreditApproval.findById(req.params.id);
   if (!approval) {
      res.status(404).json({ error: "This adjustment was not found." });
      return null;
   }
   if (approval.status !== "pending") {
      res.status(409).json({ error: "This adjustment was already " + approval.status + "." });
      return null;
   }
   // The requester can't decide their own adjustment (FR-A7 step 3)
   if (approval.requestedBy === req.user._id) {
      res.status(403).json({ error: "You can't approve or reject your own request. Another administrator must do it." });
      return null;
   }
   return approval;
}

// PATCH /api/admin/credits/:id/approve (WF-58c, WF-58e)
async function approveAdjustment(req, res) {
   const approval = await findPending(req, res);
   if (!approval) {
      return;
   }

   // Approve and apply together: if the balance check fails, the approval stays pending.
   const saved = await mongoose.connection.transaction(async session => {
      const decided = await CreditApproval.findOneAndUpdate(
         { _id: approval._id, status: "pending" },
         { $set: { status: "approved", approvedBy: req.user._id } },
         { returnDocument: "after", session }
      );
      if (!decided) {
         throw tools.httpError(409, "This adjustment was already decided by another administrator.");
      }
      await applyAdjustment(approval.userId, approval.amount, approval.reason, approval.requestedBy, req.user._id, session);
      return decided;
   });
   await notifyAdjusted(approval.userId, approval.amount, approval.reason);
   const names = await tools.namesById([approval.userId, approval.requestedBy]);
   await createNotification(approval.requestedBy, "accepted", "Adjustment approved",
      "Your " + signed(approval.amount) + " adjustment for " + names[approval.userId] + " was approved.", "/admin/ratings");
   const entry = await writeAudit(req.user._id, "Approved credit adjustment " + signed(approval.amount), "credit", approval.userId, approval.reason);

   res.json({
      approval: saved,
      message: signed(approval.amount) + " credits applied to " + names[approval.userId] + "; " + names[approval.requestedBy] + " and " +
         names[approval.userId] + " were notified; credit-history and audit entries written.",
      auditId: entry._id
   });
}

// PATCH /api/admin/credits/:id/reject  { reason }
async function rejectAdjustment(req, res) {
   const reason = tools.text((req.body || {}).reason);
   const reasonError = tools.checkReason(reason, "A reason is required to reject.");
   if (reasonError) {
      return tools.sendFieldErrors(res, { reason: reasonError });
   }

   const approval = await findPending(req, res);
   if (!approval) {
      return;
   }

   const saved = await CreditApproval.findOneAndUpdate(
      { _id: approval._id, status: "pending" },
      { $set: { status: "rejected", rejectedBy: req.user._id, rejectReason: reason } },
      { returnDocument: "after" }
   );
   if (!saved) {
      return res.status(409).json({ error: "This adjustment was already decided by another administrator." });
   }

   const names = await tools.namesById([approval.userId, approval.requestedBy]);
   await createNotification(approval.requestedBy, "info", "Adjustment rejected",
      "Your adjustment for " + names[approval.userId] + " was rejected: " + reason, "/admin/ratings");
   const entry = await writeAudit(req.user._id, "Rejected credit adjustment", "credit", approval.userId, reason);

   res.json({
      approval: saved,
      message: "Adjustment rejected. Nothing was applied; " + names[approval.requestedBy] + " was notified.",
      auditId: entry._id
   });
}

module.exports = { getUserCredits, listApprovals, requestAdjustment, approveAdjustment, rejectAdjustment };
