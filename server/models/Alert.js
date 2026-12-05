const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const alertSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   userId: { type: String, required: true, index: true },
   search: {
      origin: { type: String, required: true, trim: true, maxlength: 120 },
      destination: { type: String, required: true, trim: true, maxlength: 120 },
      date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
      after: String,
      before: String,
      nearby: Boolean
   },
   filters: {
      seats: String,
      rating: String,
      distance: String,
      schedule: Boolean
   }
}, { toJSON: { transform: showId } });

module.exports = mongoose.model("Alert", alertSchema);
