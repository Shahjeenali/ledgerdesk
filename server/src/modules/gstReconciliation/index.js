const router = require('express').Router();
const c = require('./controller');
const { requireRole } = require('../../middleware/auth');

// `protect` is already applied where the registry mounts this router.
router.post('/runs', requireRole('accountant'), c.createRun); // maker
router.get('/runs', c.listRuns);
router.get('/runs/:id', c.checkId, c.getRun);
router.get('/runs/:id/items', c.checkId, c.listItems);
router.patch('/items/:id/review', requireRole('reviewer'), c.checkId, c.reviewItem); // checker

module.exports = router;
