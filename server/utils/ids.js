const mongoose = require("mongoose");

function newId() {
   return new mongoose.Types.ObjectId().toString();
}

function showId(doc, ret) {
   ret.id = ret._id;
   delete ret._id;
   delete ret.__v;
   return ret;
}

module.exports = { newId, showId };
