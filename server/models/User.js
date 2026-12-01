const mongoose = require("mongoose");
const { newId, showId } = require("../utils/ids");

const vehicleSchema = new mongoose.Schema({
   make: { type: String, required: true, trim: true },
   model: { type: String, required: true, trim: true },
   colour: { type: String, required: true, trim: true },
   plate: { type: String, required: true, match: /^[0-9]{1,4}[A-Z]{3}$/ },
   capacity: { type: Number, required: true, min: 1, max: 7 }
}, { _id: false });

const userSchema = new mongoose.Schema({
   _id: { type: String, default: newId },
   name: { type: String, required: [true, "Enter your full name."], trim: true },
   email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@kfupm\.edu\.sa$/, "Use your KFUPM email address (…@kfupm.edu.sa)."]
   },
   passwordHash: { type: String, required: true },
   role: { type: String, enum: ["user", "admin"], default: "user" },
   verified: { type: Boolean, default: false },
   verifyToken: { type: String, default: null },
   verifySentAt: { type: Date, default: null },
   status: { type: String, enum: ["active", "suspended"], default: "active" },
   suspension: { type: Object, default: null },
   vehicleStatus: { type: String, enum: ["none", "pending", "approved", "rejected"], default: "none" },
   rejectReason: { type: String, default: "" },
   vehicle: { type: vehicleSchema, default: null },
   vehicleSubmittedAt: { type: String, default: null },
   schedule: { type: Array, default: [] }
}, {
   toJSON: {
      transform: (doc, ret) => {
         showId(doc, ret);
         delete ret.passwordHash;
         delete ret.verifyToken;
         return ret;
      }
   }
});

userSchema.index(
   { "vehicle.plate": 1 },
   { unique: true, partialFilterExpression: { "vehicle.plate": { $type: "string" } } }
);

module.exports = mongoose.model("User", userSchema);
