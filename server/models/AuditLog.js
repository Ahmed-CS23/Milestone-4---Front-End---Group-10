const mongoose = require("mongoose");
const { showId } = require("../utils/ids");

// One row for every administrator action (ids like "A-2001"). Rows are never edited or deleted.
const auditLogSchema = new mongoose.Schema({
   _id: { type: String, required: true },
   adminId: { type: String, required: true, ref: "User" },
   action: { type: String, required: true },
   targetType: { type: String, enum: ["user", "trip", "report", "rating", "credit"], required: true },
   targetId: { type: String, required: true },
   details: { type: String, default: "" },
   date: { type: String, required: true }
}, { toJSON: { transform: showId } });

auditLogSchema.index({ date: -1 });
auditLogSchema.index({ targetId: 1, action: 1 });

module.exports = mongoose.model("AuditLog", auditLogSchema, "auditLog");
