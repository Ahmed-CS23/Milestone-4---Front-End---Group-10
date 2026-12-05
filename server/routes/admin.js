const express = require("express");
const { requireAdmin } = require("../middleware/auth");
const dashboard = require("../controllers/admin/dashboardController");
const verifications = require("../controllers/admin/verificationsController");
const users = require("../controllers/admin/usersController");
const trips = require("../controllers/admin/tripsController");
const reports = require("../controllers/admin/reportsController");
const ratings = require("../controllers/admin/ratingsController");
const credits = require("../controllers/admin/creditsController");
const audit = require("../controllers/admin/auditController");

const router = express.Router();

// Every admin route needs a signed-in administrator (NFR-04)
router.use(requireAdmin);

router.get("/dashboard", dashboard.getDashboard);
router.get("/counts", dashboard.getCounts);

router.get("/verifications", verifications.listVerifications);
router.get("/verifications/:userId", verifications.getVerification);
router.patch("/verifications/:userId", verifications.decideVerification);

router.get("/users", users.listUsers);
router.get("/users/:id", users.getUser);
router.get("/users/:id/credits", credits.getUserCredits);
router.patch("/users/:id/suspend", users.suspendUser);
router.patch("/users/:id/reactivate", users.reactivateUser);

router.get("/trips", trips.listTrips);
router.get("/trips/:id", trips.getTrip);
router.patch("/trips/:id/remove", trips.removeTrip);
router.post("/trips/:id/notes", trips.annotateTrip);

router.get("/reports", reports.listReports);
router.get("/reports/:id", reports.getReport);
router.patch("/reports/:id", reports.decideReport);

router.get("/ratings", ratings.listFlagged);
router.patch("/ratings/:id", ratings.hideRating);

router.get("/credits", credits.listApprovals);
router.post("/credits", credits.requestAdjustment);
router.patch("/credits/:id/approve", credits.approveAdjustment);
router.patch("/credits/:id/reject", credits.rejectAdjustment);

router.get("/audit", audit.listAudit);

module.exports = router;
