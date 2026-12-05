const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const ratingSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   tripId: { type: String, required: true, ref: "Trip", index: true },
   fromId: { type: String, required: true, ref: "User" },
   toId: { type: String, required: true, ref: "User", index: true },
   stars: {
      type: Number,
      required: [true, "Select a rating from 1 to 5 stars."],
      min: [1, "Select a rating from 1 to 5 stars."],
      max: [5, "Select a rating from 1 to 5 stars."],
      validate: Number.isInteger
   },
   review: { type: String, trim: true, maxlength: [300, "Review must be 300 characters or fewer."], default: "" },
   date: { type: String, default: () => new Date().toISOString() },
   flagged: { type: Boolean, default: false },
   flaggedBy: String,
   deleted: { type: Boolean, default: false }
}, { toJSON: { transform: showId }, versionKey: false });

// One rating per person, per trip, per direction.
ratingSchema.index({ tripId: 1, fromId: 1, toId: 1 }, { unique: true });

module.exports = mongoose.model("Rating", ratingSchema);
