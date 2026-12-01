const express = require("express");
const { requireUser } = require("../middleware/auth");
const messages = require("../controllers/messagesController");

const router = express.Router();

router.get("/:tripId", requireUser, messages.getThread);
router.post("/:tripId", requireUser, messages.sendMessage);

module.exports = router;
