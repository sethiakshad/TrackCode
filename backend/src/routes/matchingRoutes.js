const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/authMiddleware');
const matchingController = require('../controllers/matchingController');

router.use(authenticate);

router.get('/profile', matchingController.getMyPlayerProfile);
router.post('/find-match', matchingController.findMatch);
router.post('/record-outcome', matchingController.recordMatchOutcome);

module.exports = router;

