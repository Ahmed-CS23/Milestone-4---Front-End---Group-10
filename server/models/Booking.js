const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const bookingSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   tripId: { type: String, required: true },
   riderId: { type: String, required: true, index: true },
   status: {
      type: String,
      enum: ["pending", "accepted", "declined", "cancelled", "completed", "no_show", "expired"],
      default: "pending"
   },
   note: { type: String, trim: true, maxlength: 200, default: "" },
   late: { type: Boolean, default: false },
   declineReason: String,
   cancelledBy: String,
   cancelledAt: Date
}, { toJSON: { transform: showId } });

module.exports = mongoose.model("Booking", bookingSchema);
