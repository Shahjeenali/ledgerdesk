const router = require('express').Router();
const AuditLog = require('../models/AuditLog');
const { protect, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

router.use(protect, requireRole('reviewer'));
router.get('/', asyncHandler(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
  res.json(await AuditLog.find().sort('-createdAt').limit(limit).populate('user', 'name role'));
}));

module.exports = router;
