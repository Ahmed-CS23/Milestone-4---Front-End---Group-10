const { createNotification } = require("../../utils/notify");
const { writeAudit } = require("../../utils/audit");
const tools = require("../../utils/adminTools");

// GET /api/admin/ratings : flagged ratings that are still visible (WF-57)
async function listFlagged(req, res) {
   const ratings = await tools.db().collection("ratings").find({ flagged: true, deleted: { $ne: true } }).sort({ date: -1 }).toArray();
   const names = await tools.namesById(ratings.flatMap(r => [r.fromId, r.toId]));

   res.json({
      ratings: ratings.map(r => ({
         id: r._id,
         tripId: r.tripId,
         fromId: r.fromId,
         fromName: names[r.fromId] || "Deleted user",
         toId: r.toId,
         toName: names[r.toId] || "Deleted user",
         stars: r.stars,
         review: r.review || "",
         date: r.date,
         flaggedBy: r.flaggedBy || null
      }))
   });
}

// PATCH /api/admin/ratings/:id  { reason } (WF-57a, FR-A7 steps 3, 4 and 6)
// The rating is hidden, not erased: averages skip ratings with deleted: true.
async function hideRating(req, res) {
   const reason = tools.text((req.body || {}).reason);
   const reasonError = tools.checkReason(reason, "A justification is required.");
   if (reasonError) {
      return tools.sendFieldErrors(res, { reason: reasonError });
   }

   const ratings = tools.db().collection("ratings");
   const rating = await ratings.findOne({ _id: req.params.id });
   if (!rating) {
      return res.status(404).json({ error: "This rating was not found." });
   }
   if (rating.deleted) {
      return res.status(409).json({ error: "This rating was already removed." });
   }
   if (!rating.flagged) {
      return res.status(409).json({ error: "Only flagged ratings can be removed here." });
   }

   const result = await ratings.updateOne(
      { _id: rating._id, deleted: { $ne: true } },
      { $set: { deleted: true, deletedBy: req.user._id, deleteReason: reason } }
   );
   if (result.modifiedCount === 0) {
      return res.status(409).json({ error: "This rating was already removed." });
   }

   const names = await tools.namesById([rating.fromId, rating.toId]);
   const author = names[rating.fromId] || "The author";
   const subject = names[rating.toId] || "the user";
   await createNotification(rating.fromId, "rating", "Rating removed",
      "Your " + rating.stars + "-star rating of " + subject + " was removed by an administrator. Reason: " + reason, "/account/notifications");
   const entry = await writeAudit(req.user._id, "Deleted rating", "rating", rating._id, reason);

   res.json({
      message: "Rating deleted. " + subject + "'s average recalculated; " + author + " notified; audit entry " + entry._id + " written.",
      auditId: entry._id
   });
}

module.exports = { listFlagged, hideRating };
