function errorHandler(err, req, res, next) {
   if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "The request body is not valid JSON." });
   }
   if (err.name === "ValidationError") {
      const first = Object.values(err.errors)[0];
      return res.status(400).json({ error: first.message });
   }
   if (err.code === 11000) {
      return res.status(409).json({ error: "This value is already used by another record." });
   }
   if (err.name === "CastError") {
      return res.status(400).json({ error: "Invalid value for " + err.path + "." });
   }
   if (err.status && err.status < 500) {
      return res.status(err.status).json({ error: err.message });
   }
   console.error(err);
   res.status(500).json({ error: "Something went wrong on the server." });
}

module.exports = errorHandler;
