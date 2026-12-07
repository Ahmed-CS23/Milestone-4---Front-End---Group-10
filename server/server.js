require("dotenv").config();
require("./config/env");
const app = require("./app");
const connectDB = require("./config/db");

const port = process.env.PORT || 5000;

connectDB()
   .then(() => {
      app.listen(port, () => {
         console.log("Server running on port " + port);
      });
   })
   .catch(error => {
      console.error("MongoDB connection failed: " + error.message);
      process.exit(1);
   });
