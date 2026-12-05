const express = require("express");
const { requireUser } = require("../middleware/auth");
const rider = require("../controllers/riderController");

const router = express.Router();

router.get("/trips", requireUser, rider.searchTrips);
router.get("/trips/:id", requireUser, rider.getTrip);
router.get("/bookings/mine", requireUser, rider.myBookings);
router.post("/bookings", requireUser, rider.requestSeat);
router.delete("/bookings/:id", requireUser, rider.cancelBooking);
router.post("/bookings/:id/rating", requireUser, rider.rateDriver);
router.get("/alerts", requireUser, rider.listAlerts);
router.post("/alerts", requireUser, rider.saveAlert);
router.delete("/alerts/:id", requireUser, rider.deleteAlert);

module.exports = router;
