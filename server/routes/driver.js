const express = require("express");
const { requireUser } = require("../middleware/auth");
const driver = require("../controllers/driverController");

const router = express.Router();

router.get("/trips", requireUser, driver.myTrips);
router.post("/trips", requireUser, driver.postTrip);
router.get("/trips/:id", requireUser, driver.getTrip);
router.patch("/trips/:id", requireUser, driver.editTrip);
router.delete("/trips/:id", requireUser, driver.cancelTrip);
router.post("/trips/:id/complete", requireUser, driver.completeTrip);
router.post("/trips/:id/ratings", requireUser, driver.rateRiders);
router.patch("/bookings/:id/accept", requireUser, driver.acceptRequest);
router.patch("/bookings/:id/decline", requireUser, driver.declineRequest);
router.get("/schedule", requireUser, driver.getSchedule);
router.put("/schedule", requireUser, driver.saveSchedule);
router.post("/recurring", requireUser, driver.createRecurring);

// Form errors also list the problem with each field (README, "Errors").
router.use((err, req, res, next) => {
   if (err.fields && err.status && err.status < 500) {
      return res.status(err.status).json({ error: err.message, fields: err.fields });
   }
   next(err);
});

module.exports = router;
