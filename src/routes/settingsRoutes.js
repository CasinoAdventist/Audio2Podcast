// Routes for reading and saving the app's settings (the Settings page).

const express = require('express');
const router = express.Router();
const settingsController = require('../controllers/settingsController');

router.get('/', settingsController.get);
router.get('/check-folder', settingsController.checkFolder);
router.put('/', settingsController.save);
router.post('/download-feed', settingsController.downloadFeed);

module.exports = router;
