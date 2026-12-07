require("dotenv").config();
require("./config/env");

const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const connectDB = require("./config/db");
const errorHandler = require("./middleware/errorHandler");

const app = express();

const isProduction = process.env.NODE_ENV === "production";
const clientDist = path.join(__dirname, "..", "dist");

// The host ends HTTPS at its proxy, so trust it and send plain HTTP visitors to HTTPS.
app.set("trust proxy", 1);
if (isProduction) {
   app.use((req, res, next) => {
      if (req.secure || req.path === "/api/health") return next();
      res.redirect(301, "https://" + req.headers.host + req.originalUrl);
   });
}

app.use(helmet({
   contentSecurityPolicy: {
      directives: {
         defaultSrc: ["'self'"],
         imgSrc: ["'self'", "data:"],
         styleSrc: ["'self'", "'unsafe-inline'"],
         connectSrc: ["'self'"]
      }
   }
}));
app.use(compression());
// The pages and the API share one origin in production, so other sites get no CORS access.
app.use(cors({ origin: process.env.CLIENT_URL || false }));
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (req, res) => {
   res.json({ ok: true });
});

// Every API request waits for the database connection.
app.use("/api", (req, res, next) => {
   connectDB().then(() => next(), next);
});

app.use("/api/auth", require("./routes/auth"));
app.use("/api/users", require("./routes/users"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/messages", require("./routes/messages"));
app.use("/api/reports", require("./routes/reports"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/driver", require("./routes/driver"));
app.use("/api/credits", require("./routes/credits"));
app.use("/api", require("./routes/rider"));

// Unknown API routes return JSON.
app.use("/api", (req, res) => {
   res.status(404).json({ error: "Route not found." });
});

// On a Node host the same server sends the built pages (on Vercel the CDN does this).
if (isProduction && !process.env.VERCEL) {
   app.use(express.static(clientDist, { maxAge: "7d", index: false }));
   app.get(/.*/, (req, res) => {
      res.sendFile(path.join(clientDist, "index.html"));
   });
}

app.use((req, res) => {
   res.status(404).json({ error: "Route not found." });
});

app.use(errorHandler);

module.exports = app;
