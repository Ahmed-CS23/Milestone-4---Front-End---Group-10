// Vercel serverless entry: every /api request is handled by the Express app.
require("../server/config/env");
module.exports = require("../server/app");
