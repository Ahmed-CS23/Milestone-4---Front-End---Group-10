const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const messageSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   tripId: { type: String, required: true },
   fromId: { type: String, required: true, ref: "User" },
   toId: { type: String, required: true, ref: "User" },
   text: { type: String, required: true, trim: true, maxlength: 500 },
   date: { type: Date, default: Date.now }
}, { toJSON: { transform: showId } });

module.exports = mongoose.model("Message", messageSchema);
