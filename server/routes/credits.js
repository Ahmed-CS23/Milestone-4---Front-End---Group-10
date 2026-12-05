const express = require("express");
const { requireUser } = require("../middleware/auth");
const { getCredits } = require("../controllers/creditsController");

const router = express.Router();
router.get("/", requireUser, getCredits);

module.exports = router;
