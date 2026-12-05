const AuditLog = require("../../models/AuditLog");
const tools = require("../../utils/adminTools");

const PAGE_SIZE = 50;

// GET /api/admin/audit?targetId=&page= : newest first
async function listAudit(req, res) {
   const targetId = tools.text(req.query.targetId);
   const page = req.query.page === undefined ? 1 : Number(req.query.page);
   if (!Number.isInteger(page) || page < 1) {
      return res.status(400).json({ error: "Page must be a whole number from 1." });
   }

   const filter = targetId !== "" ? { targetId: targetId } : {};
   const [total, entries] = await Promise.all([
      AuditLog.countDocuments(filter),
      AuditLog.find(filter).sort({ date: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)
   ]);
   const names = await tools.namesById(entries.map(e => e.adminId));

   res.json({
      entries: entries.map(e => ({ ...e.toJSON(), adminName: names[e.adminId] || "" })),
      total: total,
      page: page,
      pages: Math.max(1, Math.ceil(total / PAGE_SIZE))
   });
}

module.exports = { listAudit };
