const User = require("../../models/User");
const Report = require("../../models/Report");
const CreditApproval = require("../../models/CreditApproval");
const tools = require("../../utils/adminTools");

// Numbers for the pink badges in the admin sidebar
async function countsNeedingAttention() {
   const [pendingVerifications, openReports, escalated, pendingApprovals] = await Promise.all([
      User.countDocuments({ role: "user", vehicleStatus: "pending" }),
      Report.countDocuments({ status: { $ne: "closed" } }),
      Report.countDocuments({ status: "escalated" }),
      CreditApproval.countDocuments({ status: "pending" })
   ]);
   return { pendingVerifications, openReports, escalated, pendingApprovals };
}

// GET /api/admin/counts
async function getCounts(req, res) {
   res.json(await countsNeedingAttention());
}

// GET /api/admin/dashboard?from=2026-08-23&to=2026-12-17 (FR-A8)
async function getDashboard(req, res) {
   const from = tools.text(req.query.from) || tools.TERM_START;
   const to = tools.text(req.query.to) || tools.TERM_END;

   if (!tools.DAY_FORMAT.test(from) || !tools.DAY_FORMAT.test(to)) {
      return res.status(400).json({ error: "Dates must look like 2026-11-15." });
   }
   if (to <= from) {
      return res.status(400).json({ error: "End date must be after the start date." });
   }
   if (from < tools.TERM_START || to > tools.TERM_END) {
      return res.status(400).json({ error: "Choose dates within " + tools.TERM_TEXT + "." });
   }

   const db = tools.db();
   const now = new Date();

   // Trips that depart inside the range
   const trips = await db.collection("trips")
      .find({ departure: { $gte: from, $lte: to + "T23:59" } })
      .project({ origin: 1, destination: 1, departure: 1, status: 1, seatsLeft: 1 })
      .toArray();
   const tripIds = trips.map(t => t._id);

   const [seats, circulation, newAccounts, counts] = await Promise.all([
      // Seats filled = accepted or completed bookings on those trips
      db.collection("bookings")
         .find({ tripId: { $in: tripIds }, status: { $in: ["accepted", "completed"] } })
         .project({ tripId: 1 })
         .toArray(),
      // Credits in circulation = sum of every balance
      db.collection("credits").aggregate([
         { $match: { type: { $in: ["starting", "earned", "spent", "admin"] } } },
         { $group: { _id: null, total: { $sum: "$amount" } } }
      ]).toArray(),
      // Starting credits are given when the email is verified (FR-R1 step 6)
      db.collection("credits").countDocuments({ type: "starting", date: { $gte: from, $lte: to } }),
      countsNeedingAttention()
   ]);

   // Completion rate = completed ÷ departed
   const departed = trips.filter(t => new Date(t.departure) < now && t.status !== "cancelled" && t.status !== "removed");
   const completed = departed.filter(t => t.status === "completed");
   const activeTrips = trips.filter(t => {
      const state = tools.tripState(t, now);
      return state === "open" || state === "full";
   });

   // Top routes and seats per day
   const seatsByTrip = {};
   seats.forEach(b => {
      seatsByTrip[b.tripId] = (seatsByTrip[b.tripId] || 0) + 1;
   });
   const routes = {};
   const perDay = {};
   trips.forEach(t => {
      const name = t.origin + " → " + t.destination;
      if (!routes[name]) {
         routes[name] = { name: name, trips: 0, seats: 0 };
      }
      routes[name].trips = routes[name].trips + 1;
      routes[name].seats = routes[name].seats + (seatsByTrip[t._id] || 0);
      if (seatsByTrip[t._id]) {
         const day = t.departure.substring(0, 10);
         perDay[day] = (perDay[day] || 0) + seatsByTrip[t._id];
      }
   });

   res.json({
      from: from,
      to: to,
      stats: {
         activeTrips: activeTrips.length,
         seatsFilled: seats.length,
         completionRate: departed.length > 0 ? Math.round(completed.length / departed.length * 100) + "%" : "—",
         credits: circulation.length > 0 ? circulation[0].total : 0,
         newAccounts: newAccounts,
         openReports: counts.openReports,
         escalated: counts.escalated,
         pendingVerifications: counts.pendingVerifications,
         pendingApprovals: counts.pendingApprovals,
         topRoutes: Object.values(routes).sort((a, b) => b.trips - a.trips).slice(0, 5),
         days: Object.keys(perDay).sort().map(day => ({ day: day, seats: perDay[day] })),
         hasData: trips.length > 0 || newAccounts > 0
      }
   });
}

module.exports = { getDashboard, getCounts };
