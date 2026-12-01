const jwt = require("jsonwebtoken");
const User = require("../models/User");

async function requireUser(req, res, next) {
   const header = req.headers.authorization || "";
   if (!header.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Sign in to continue." });
   }

   let payload;
   try {
      payload = jwt.verify(header.substring(7), process.env.JWT_SECRET);
   }
   catch (error) {
      return res.status(401).json({ error: "Your session has expired. Sign in again." });
   }

   const user = await User.findById(payload.userId);
   if (!user) {
      return res.status(401).json({ error: "Sign in to continue." });
   }
   if (user.status === "suspended") {
      return res.status(403).json({ error: "Your account is suspended." });
   }
   if (!user.verified) {
      return res.status(403).json({ error: "Verify your email before signing in." });
   }

   req.user = user;
   next();
}

async function requireAdmin(req, res, next) {
   return requireUser(req, res, () => {
      if (req.user.role !== "admin") {
         return res.status(403).json({ error: "Administrator pages need an administrator account." });
      }
      next();
   });
}

module.exports = { requireUser, requireAdmin };
