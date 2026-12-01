const express = require("express");
const { requireUser } = require("../middleware/auth");
const users = require("../controllers/usersController");

const router = express.Router();

router.patch("/me/vehicle", requireUser, users.updateVehicle);
router.get("/:id", requireUser, users.getProfile);

module.exports = router;
