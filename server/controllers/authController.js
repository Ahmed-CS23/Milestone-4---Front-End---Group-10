const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const { newId } = require("../utils/ids");
const today = require("../utils/today");

const DAY = 24 * 60 * 60 * 1000;

function makeToken(user) {
   return jwt.sign({ userId: user._id }, process.env.JWT_SECRET, { expiresIn: "1d" });
}

function text(value) {
   return typeof value === "string" ? value.trim() : "";
}

async function signup(req, res) {
   const body = req.body || {};
   const name = text(body.name);
   const email = text(body.email).toLowerCase();
   const password = typeof body.password === "string" ? body.password : "";
   const offerSeats = body.offerSeats === true;
   const vehicle = body.vehicle || {};
   const plate = text(vehicle.plate).replace(/\s/g, "").toUpperCase();
   const fields = {};

   if (name === "") {
      fields.name = "Enter your full name.";
   }
   if (!/^[^\s@]+@kfupm\.edu\.sa$/.test(email)) {
      fields.email = "Use your KFUPM email address (…@kfupm.edu.sa).";
   }
   else if (await User.exists({ email: email })) {
      fields.email = "An account with this email already exists — sign in instead.";
   }
   if (password.length < 8) {
      fields.password = "Password must be at least 8 characters.";
   }
   else if (!/[A-Za-z]/.test(password)) {
      fields.password = "Password must include at least one letter.";
   }
   else if (!/[0-9]/.test(password)) {
      fields.password = "Password must include at least one digit.";
   }
   if (offerSeats) {
      if (text(vehicle.make) === "") {
         fields.make = "Enter the vehicle’s make.";
      }
      if (text(vehicle.model) === "") {
         fields.model = "Enter the vehicle’s model.";
      }
      if (text(vehicle.colour) === "") {
         fields.colour = "Enter the vehicle’s colour.";
      }
      if (!/^[0-9]{1,4}[A-Z]{3}$/.test(plate)) {
         fields.plate = "Enter the plate as 1–4 digits and 3 letters.";
      }
      else if (await User.exists({ "vehicle.plate": plate })) {
         fields.plate = "This plate is already registered to another account.";
      }
      if (![1, 2, 3, 4, 5, 6, 7].includes(Number(vehicle.capacity))) {
         fields.capacity = "Capacity must be a whole number from 1 to 7.";
      }
   }

   const count = Object.keys(fields).length;
   if (count > 0) {
      const status = fields.email && fields.email.startsWith("An account") && count === 1 ? 409 : 400;
      return res.status(status).json({ error: "Fix " + count + (count === 1 ? " field" : " fields") + " to continue", fields: fields });
   }

   const user = await User.create({
      name: name,
      email: email,
      passwordHash: await bcrypt.hash(password, 10),
      vehicleStatus: offerSeats ? "pending" : "none",
      vehicle: offerSeats ? {
         make: text(vehicle.make),
         model: text(vehicle.model),
         colour: text(vehicle.colour),
         plate: plate,
         capacity: Number(vehicle.capacity)
      } : null,
      vehicleSubmittedAt: offerSeats ? today() : null,
      verifyToken: crypto.randomBytes(24).toString("hex"),
      verifySentAt: new Date()
   });

   res.status(201).json({ user: user, verifyToken: user.verifyToken });
}

async function verify(req, res) {
   const token = text((req.body || {}).token);
   if (token === "") {
      return res.status(400).json({ error: "The verification token is missing." });
   }

   const user = await User.findOne({ verifyToken: token });
   if (!user || user.verified) {
      return res.status(400).json({ error: "The link is invalid or has already been used." });
   }
   if (!user.verifySentAt || Date.now() - user.verifySentAt.getTime() >= DAY) {
      return res.status(410).json({ error: "This link has expired. Send a new link." });
   }

   user.verified = true;
   user.verifyToken = null;
   await user.save();

   await mongoose.connection.collection("credits").insertOne({
      _id: newId(),
      userId: user._id,
      type: "starting",
      amount: 2,
      label: "Starting credits",
      date: today()
   });

   res.json({ user: user, token: makeToken(user) });
}

async function resend(req, res) {
   const email = text((req.body || {}).email).toLowerCase();
   if (email === "") {
      return res.status(400).json({ error: "Enter your university email." });
   }

   const user = await User.findOne({ email: email });
   if (!user) {
      return res.status(404).json({ error: "Account not found." });
   }
   if (user.verified) {
      return res.status(409).json({ error: "This email is already verified. Sign in instead." });
   }

   if (user.verifySentAt) {
      const seconds = Math.floor((Date.now() - user.verifySentAt.getTime()) / 1000);
      if (seconds < 60) {
         return res.status(429).json({ error: "You can resend the link in " + (60 - seconds) + " seconds." });
      }
   }

   user.verifyToken = crypto.randomBytes(24).toString("hex");
   user.verifySentAt = new Date();
   await user.save();

   res.json({ message: "A new link was sent. Open the newest link within 24 hours.", verifyToken: user.verifyToken });
}

async function signinAs(req, res, role) {
   const body = req.body || {};
   const email = text(body.email).toLowerCase();
   const password = typeof body.password === "string" ? body.password : "";

   if (email === "") {
      return res.status(400).json({ error: "Enter your university email." });
   }
   if (password === "") {
      return res.status(400).json({ error: "Enter your password." });
   }

   const user = await User.findOne({ email: email, role: role });
   if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
   }
   if (!user.verified) {
      return res.status(403).json({ error: "Verify your email before signing in." });
   }
   if (user.status === "suspended") {
      return res.status(403).json({ error: "Your account is suspended." });
   }

   res.json({ user: user, token: makeToken(user) });
}

function signin(req, res) {
   return signinAs(req, res, "user");
}

function adminSignin(req, res) {
   return signinAs(req, res, "admin");
}

function signout(req, res) {
   res.json({ message: "Signed out." });
}

function me(req, res) {
   res.json({ user: req.user });
}

module.exports = { signup, verify, resend, signin, adminSignin, signout, me };
