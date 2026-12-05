const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

// A credit adjustment above the threshold waits here until a second administrator decides (FR-A7 step 3).
const creditApprovalSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   userId: { type: String, required: true, ref: "User" },
   amount: {
      type: Number,
      required: true,
      validate: {
         validator: value => Number.isInteger(value) && value !== 0,
         message: "Enter a whole number other than 0."
      }
   },
   reason: { type: String, required: true, trim: true, maxlength: 500 },
   requestedBy: { type: String, required: true, ref: "User" },
   approvedBy: { type: String, default: null },
   rejectedBy: { type: String, default: null },
   rejectReason: { type: String, default: "" },
   status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
   date: { type: String, required: true }
}, { toJSON: { transform: showId } });

creditApprovalSchema.index({ status: 1 });

module.exports = mongoose.model("CreditApproval", creditApprovalSchema, "creditApprovals");
