const express = require("express");
const { requireUser } = require("../middleware/auth");
const notifications = require("../controllers/notificationsController");

const router = express.Router();

router.get("/", requireUser, notifications.getMine);
router.patch("/read-all", requireUser, notifications.markAllRead);
router.patch("/:id/read", requireUser, notifications.markRead);

module.exports = router;
