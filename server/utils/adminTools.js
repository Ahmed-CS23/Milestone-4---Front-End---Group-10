const mongoose = require("mongoose");
const User = require("../models/User");

// Term 261 (same dates as src/admin/adminData.js)
const TERM_START = "2026-08-23";
const TERM_END = "2026-12-17";
const TERM_TEXT = "Term 261 (23 Aug 2026 – 17 Dec 2026)";

// Credit adjustments bigger than this need a second administrator (assumption A-17)
const ADJUST_THRESHOLD = 5;

const HOUR = 60 * 60 * 1000;
const DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
const BALANCE_TYPES = ["starting", "earned", "spent", "admin"];

function db() {
   return mongoose.connection;
}

function text(value) {
   return typeof value === "string" ? value.trim() : "";
}

// Search text is used inside a regular expression, so special characters must be escaped
function escapeRegex(value) {
   return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function pad(n) {
   return n < 10 ? "0" + n : "" + n;
}

// "2026-11-15T07:15" in server time: the same format the trips use for departure
function localStamp(date) {
   return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
      "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

// "2026-11-22": today + n days
function dayFromToday(n) {
   const date = new Date();
   date.setDate(date.getDate() + n);
   return localStamp(date).substring(0, 10);
}

// The state the pages show. Same rules as getTripState in src/driver/driverUtils.js
function tripState(trip, now) {
   if (["completed", "cancelled", "removed", "expired"].includes(trip.status)) {
      return trip.status;
   }
   const hours = (now - new Date(trip.departure)) / HOUR;
   if (hours < 0) {
      return trip.status === "full" || trip.seatsLeft <= 0 ? "full" : "open";
   }
   if (hours <= 48) {
      return "awaiting";
   }
   return "expired";
}

// Mongo filter for trips in one state. Mirrors tripState() so lists can be filtered in the database.
function stateFilter(state, now) {
   const nowText = localStamp(now);
   const cutoff = localStamp(new Date(now.getTime() - 48 * HOUR));
   const live = { $in: ["open", "full"] };

   if (state === "open") {
      return { status: "open", departure: { $gt: nowText }, seatsLeft: { $gt: 0 } };
   }
   if (state === "full") {
      return { status: live, departure: { $gt: nowText }, $or: [{ status: "full" }, { seatsLeft: { $lte: 0 } }] };
   }
   if (state === "awaiting") {
      return { status: live, departure: { $lte: nowText, $gte: cutoff } };
   }
   if (state === "expired") {
      return { $or: [{ status: "expired" }, { status: live, departure: { $lt: cutoff } }] };
   }
   return { status: state };
}

// { "u1": "Faisal A.", ... } for a list of user ids, in one query
async function namesById(ids) {
   const unique = [...new Set(ids.filter(Boolean))];
   const users = await User.find({ _id: { $in: unique } }, { name: 1 });
   const names = {};
   users.forEach(u => {
      names[u._id] = u.name;
   });
   return names;
}

// { "u2": { rating: 4.5, count: 2 } } from ratings that are not deleted
async function ratingsById(ids) {
   const rows = await db().collection("ratings").aggregate([
      { $match: { toId: { $in: ids }, deleted: { $ne: true } } },
      { $group: { _id: "$toId", total: { $sum: "$stars" }, count: { $sum: 1 } } }
   ]).toArray();
   const result = {};
   rows.forEach(r => {
      result[r._id] = { rating: Math.round((r.total / r.count) * 10) / 10, count: r.count };
   });
   return result;
}

// Balance, held and available credits (team rule from TEAM_PLAN_BACKEND.md section 5).
// TODO: switch to getBalance() in utils/credits.js once the rider branch is merged.
async function creditSummary(userId) {
   const rows = await db().collection("credits").aggregate([
      { $match: { userId: userId, type: { $in: BALANCE_TYPES } } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
   ]).toArray();
   const balance = rows.length > 0 ? rows[0].total : 0;
   const held = await db().collection("bookings").countDocuments({ riderId: userId, status: { $in: ["pending", "accepted"] } });
   return { balance: balance, held: held, available: balance - held };
}

// Completed trips as a driver plus completed rides as a rider
async function completedCount(userId) {
   const driven = await db().collection("trips").countDocuments({ driverId: userId, status: "completed" });
   const ridden = await db().collection("bookings").countDocuments({ riderId: userId, status: "completed" });
   return driven + ridden;
}

// "driver", "rider" or "admin": how a person took part in a report
function roleText(user, trip) {
   if (!user) {
      return "";
   }
   if (user.role === "admin") {
      return "admin";
   }
   if (trip) {
      return trip.driverId === user._id ? "driver" : "rider";
   }
   return user.vehicleStatus === "approved" ? "driver" : "rider";
}

// "Active", "Suspended" or "Unverified"
function userStatus(user) {
   if (user.status === "suspended") {
      return "Suspended";
   }
   return user.verified ? "Active" : "Unverified";
}

// "Administrator", "Rider · Driver" or "Rider"
function capabilityText(user) {
   if (user.role === "admin") {
      return "Administrator";
   }
   return user.vehicleStatus === "approved" ? "Rider · Driver" : "Rider";
}

// Reason checks shared by suspend, reactivate, reject, delete...
function checkReason(value, emptyMessage) {
   if (value === "") {
      return emptyMessage;
   }
   if (value.length > 500) {
      return "Must be 500 characters or fewer.";
   }
   return "";
}

// 400 with the first problem as the message and every problem in "fields" (same shape as routes/reports.js)
function sendFieldErrors(res, fields) {
   const first = Object.values(fields)[0];
   return res.status(400).json({ error: first, fields: fields });
}

module.exports = {
   TERM_START, TERM_END, TERM_TEXT, ADJUST_THRESHOLD, DAY_FORMAT,
   db, text, escapeRegex, localStamp, dayFromToday, tripState, stateFilter,
   namesById, ratingsById, creditSummary, completedCount,
   roleText, userStatus, capabilityText, checkReason, sendFieldErrors
};
