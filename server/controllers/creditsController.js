const Credit = require("../models/Credit");
const User = require("../models/User");
const { getBalance } = require("../utils/credits");
const { expireRequests } = require("../utils/riderBookings");

async function getCredits(req, res) {
   const userId = req.user.id;
   await expireRequests(userId);
   const credits = await getBalance(userId);
   const history = await Credit.find({ userId }).sort({ date: -1, _id: -1 });
   const adminIds = history.filter(entry => entry.type === "admin" && entry.adminId).map(entry => entry.adminId);
   const admins = await User.find({ _id: { $in: adminIds } }).select("name").lean();
   const names = new Map(admins.map(admin => [admin._id, admin.name]));
   res.json({
      ...credits,
      history: history.map(entry => ({ ...entry.toJSON(), adminName: names.get(entry.adminId) }))
   });
}

module.exports = { getCredits };
