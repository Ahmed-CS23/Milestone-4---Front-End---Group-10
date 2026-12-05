const mongoose = require("mongoose");
const { showId } = require("../utils/ids");

// Reports are created by routes/reports.js (ids like "R-1001") and decided by administrators.
const reportSchema = new mongoose.Schema({
   _id: { type: String, required: true },
   reporterId: { type: String, required: true, ref: "User" },
   subjectId: { type: String, required: true, ref: "User" },
   tripId: { type: String, default: null },
   category: { type: String, required: true },
   details: { type: String, required: true, minlength: 10, maxlength: 500 },
   status: { type: String, enum: ["open", "investigating", "escalated", "closed"], default: "open" },
   outcome: { type: String, enum: ["", "Dismiss", "Warn", "Suspend"], default: "" },
   note: { type: String, default: "", maxlength: 500 },
   closedBy: { type: String, default: null },
   date: { type: String, required: true }
}, { toJSON: { transform: showId } });

reportSchema.index({ status: 1, date: -1 });
reportSchema.index({ subjectId: 1 });
reportSchema.index({ tripId: 1 });

module.exports = mongoose.model("Report", reportSchema, "reports");
