const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const creditSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   userId: { type: String, required: true, index: true },
   type: { type: String, enum: ["starting", "earned", "spent", "held", "released", "admin"], required: true },
   amount: { type: Number, required: true, validate: Number.isInteger },
   label: { type: String, required: true },
   date: { type: String, default: () => new Date().toISOString() },
   bookingId: String,
   adminId: String,
   justification: String
}, { toJSON: { transform: showId } });

module.exports = mongoose.model("Credit", creditSchema);
