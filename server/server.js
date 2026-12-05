require("dotenv").config();
const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(cors({ origin: process.env.CLIENT_URL }));
app.use(express.json());

app.use("/api/auth", require("./routes/auth"));
app.use("/api/users", require("./routes/users"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/messages", require("./routes/messages"));
app.use("/api/reports", require("./routes/reports"));
app.use("/api/admin", require("./routes/admin"));
app.use("/api/driver", require("./routes/driver"));
app.use("/api/credits", require("./routes/credits"));
app.use("/api", require("./routes/rider"));

app.use((req, res) => {
   res.status(404).json({ error: "Route not found." });
});

app.use(errorHandler);

const port = process.env.PORT || 5000;

connectDB().then(() => {
   app.listen(port, () => {
      console.log("Server running on port " + port);
   });
});
