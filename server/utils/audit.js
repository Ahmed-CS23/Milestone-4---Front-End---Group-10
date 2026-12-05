const AuditLog = require("../models/AuditLog");

// Write one audit row and return it, so pages can show the entry id ("A-2001").
// Ids count up. If two admins write at the same moment, the second one takes the next number.
async function writeAudit(adminId, action, targetType, targetId, details) {
   let number = 2001 + (await AuditLog.countDocuments());
   for (let attempt = 0; attempt < 20; attempt++) {
      try {
         return await AuditLog.create({
            _id: "A-" + number,
            adminId: adminId,
            action: action,
            targetType: targetType,
            targetId: targetId,
            details: details || "",
            date: new Date().toISOString()
         });
      }
      catch (error) {
         if (error.code !== 11000) {
            throw error;
         }
         number = number + 1;
      }
   }
   throw new Error("Could not write the audit entry.");
}

module.exports = { writeAudit };
