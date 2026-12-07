const crypto = require("crypto");

// Trip and schedule times are stored as local Saudi times, so the server uses the same time zone.
process.env.TZ = process.env.TZ || "Asia/Riyadh";

// The Vercel MongoDB Atlas integration names the connection string MONGODB_URI.
process.env.MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI;

// When no JWT_SECRET is set, derive a stable secret from the private database connection string,
// so every server instance signs and verifies tokens with the same key.
if (!process.env.JWT_SECRET && process.env.MONGO_URI) {
   process.env.JWT_SECRET = crypto.createHash("sha256").update("uniride-jwt:" + process.env.MONGO_URI).digest("hex");
}
