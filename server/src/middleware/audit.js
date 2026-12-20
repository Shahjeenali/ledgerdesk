const AuditLog = require('../models/AuditLog');

// Records who did what. A logging failure must never break the user's request.
async function audit(req, action, entityType, entityId, details) {
  try {
    await AuditLog.create({ user: req.user._id, action, entityType, entityId, details });
  } catch (err) {
    console.error('Audit log failed:', err.message);
  }
}

module.exports = audit;
