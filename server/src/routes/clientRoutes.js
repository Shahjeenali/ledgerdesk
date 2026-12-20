const router = require('express').Router();
const c = require('../controllers/clientController');
const { protect, requireRole } = require('../middleware/auth');

router.use(protect); // every client route needs a logged-in user
router.get('/', c.list);
router.get('/:id', c.checkId, c.getOne);
router.post('/', requireRole('accountant'), c.create);
router.put('/:id', requireRole('accountant'), c.checkId, c.update);
router.delete('/:id', requireRole('accountant'), c.checkId, c.remove);

module.exports = router;
