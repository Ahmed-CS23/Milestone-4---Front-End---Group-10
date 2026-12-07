const mongoose = require("mongoose");

let connecting = null;

// Connects once and reuses the connection (serverless functions keep it between requests).
function connectDB() {
   if (mongoose.connection.readyState === 1) {
      return Promise.resolve(mongoose.connection);
   }
   if (!connecting) {
      connecting = mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 })
         .then(() => {
            console.log("MongoDB connected");
            return mongoose.connection;
         })
         .catch(error => {
            connecting = null;
            throw error;
         });
   }
   return connecting;
}

module.exports = connectDB;
