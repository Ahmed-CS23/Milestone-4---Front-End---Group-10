const express = require("express");
const { requireUser } = require("../middleware/auth");
const reports = require("../controllers/reportsController");

const router = express.Router();

router.post("/", requireUser, reports.createReport);

module.exports = router;
