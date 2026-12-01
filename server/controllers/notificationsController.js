const Notification = require("../models/Notification");

async function getMine(req, res) {
   const notifications = await Notification.find({ userId: req.user._id }).sort({ date: -1, _id: -1 });
   const unread = notifications.filter(n => !n.read).length;
   res.json({ notifications: notifications, unread: unread });
}

async function markRead(req, res) {
   const notification = await Notification.findById(req.params.id);
   if (!notification) {
      return res.status(404).json({ error: "Notification not found." });
   }
   if (notification.userId !== req.user._id) {
      return res.status(403).json({ error: "This notification belongs to another account." });
   }
   notification.read = true;
   await notification.save();
   res.json({ notification: notification });
}

async function markAllRead(req, res) {
   const result = await Notification.updateMany({ userId: req.user._id, read: false }, { read: true });
   res.json({ updated: result.modifiedCount });
}

module.exports = { getMine, markRead, markAllRead };
