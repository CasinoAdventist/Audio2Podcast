// This file defines the routes for uploading audio files and authenticating with Google.

const express = require('express');
const router = express.Router();
const fileController = require('../controllers/fileController');

// Route for uploading audio files (and optional PDF attachment)
router.post('/upload', fileController.uploadAudio);

// Routes for files that are sent as soon as they are chosen, ahead of the Upload button
router.post('/stage', fileController.stageFile);
router.delete('/stage/:id', fileController.discardStaged);
router.post('/stage-discard', fileController.discardStaged);

// Route for the input limits and time zone the pages should use
router.get('/settings', fileController.settings);

// Route for listing all feed entries
router.get('/entries', fileController.listEntries);

// Route for updating an existing feed entry by GUID
router.put('/entries/:guid', fileController.updateEntry);

// Route for checking that an episode's audio/slides links work
router.post('/check-duplicates', fileController.checkDuplicates);
router.post('/check-links', fileController.checkLinks);

// Route for the names Google Drive shows for an episode's files
router.post('/drive-names', fileController.driveNames);

// Route for removing a feed entry by GUID (the audio file on Google Drive is kept)
router.delete('/entries/:guid', fileController.deleteEntry);

module.exports = router;
