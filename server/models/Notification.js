const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const notificationSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   userId: { type: String, required: true, ref: "User" },
   type: { type: String, default: "" },
   title: { type: String, default: "" },
   text: { type: String, required: true },
   link: { type: String, default: "" },
   read: { type: Boolean, default: false },
   date: { type: String, required: true }
}, { toJSON: { transform: showId } });

module.exports = mongoose.model("Notification", notificationSchema);
