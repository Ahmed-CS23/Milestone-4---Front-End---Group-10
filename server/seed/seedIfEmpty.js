// Runs during deployment: loads the sample data only when the database has no users yet,
// so redeploying never wipes real data.
require("dotenv").config();
require("../config/env");
const { execFileSync } = require("child_process");
const path = require("path");
const mongoose = require("mongoose");

async function main() {
   if (!process.env.MONGO_URI) {
      console.log("No database connection string, skipping the seed.");
      return;
   }
   await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
   const users = await mongoose.connection.collection("users").countDocuments();
   await mongoose.disconnect();
   if (users > 0) {
      console.log("Database already has " + users + " users, skipping the seed.");
      return;
   }
   execFileSync(process.execPath, [path.join(__dirname, "seed.js")], { stdio: "inherit", env: process.env });
}

main().catch(error => {
   console.error("Seed check failed: " + error.message);
   process.exit(1);
});
