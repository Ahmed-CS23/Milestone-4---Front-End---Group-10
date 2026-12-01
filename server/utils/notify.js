const Notification = require("../models/Notification");
const today = require("./today");

async function createNotification(userId, type, title, text, link) {
   return Notification.create({
      userId: userId,
      type: type,
      title: title,
      text: text,
      link: link || "",
      read: false,
      date: today()
   });
}

module.exports = { createNotification };
