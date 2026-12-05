const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const departureFormat = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/;

const tripSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   driverId: { type: String, required: true, ref: "User", index: true },
   origin: { type: String, required: [true, "Choose where you are leaving from."], trim: true, maxlength: 120 },
   destination: { type: String, required: [true, "Choose a destination."], trim: true, maxlength: 120 },
   pickup: { type: String, trim: true, maxlength: 120, default: "" },
   pickupKm: Number,
   departure: { type: String, required: true, match: [departureFormat, "Choose a valid date and time."] },
   seats: { type: Number, required: true, min: 1, max: 7, validate: Number.isInteger },
   seatsLeft: { type: Number, required: true, min: 0, max: 7, validate: Number.isInteger },
   note: { type: String, trim: true, maxlength: [200, "Note must be 200 characters or fewer."], default: "" },
   status: {
      type: String,
      enum: ["open", "full", "cancelled", "completed", "expired", "removed"],
      default: "open"
   },
   seriesId: String,
   completedAt: String,
   cancelledAt: String,
   cancelReason: String,
   lastChange: String,
   createdAt: { type: String, default: () => new Date().toISOString() },
   riderBookingRevision: { type: Number, default: 0 }
}, { toJSON: { transform: showId }, versionKey: false });

tripSchema.index({ driverId: 1, departure: 1 });
tripSchema.index({ status: 1, departure: 1 });

module.exports = mongoose.model("Trip", tripSchema);
