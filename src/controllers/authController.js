// FILE: /node-audio-upload-app/node-audio-upload-app/src/controllers/fileController.js

const { checkPushAccess } = require('../services/githubService');
const config = require('../config');
const { authenticate, authenticateCallback, generateAuthUrl } = require('../services/googleDriveService');

const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

exports.authenticate = async (req, res) => {
    try {
        try {
            // Check if authenticated with Google Drive (unless asked to sign in again).
            if (req.query.force || !config.googleTokenOk(config.get().google.token)) throw new Error('Signing in again.');
            await authenticate();
            res.status(200).send('Already authenticated. <a href="/settings">Back to settings</a>');
        }
        catch (error) {
            // Not authenticated, redirect to Google OAuth.
            const redirectUrl = await generateAuthUrl();
            res.redirect(redirectUrl);
        }
    } catch (error) {
        console.error(error.message);
        res.status(500).send(`${escapeHtml(error.message)} <a href="/settings">Open settings</a>`);
    }
};
exports.authenticateCallback = async (req, res) => {
    try {
        const { code } = req.query;
        await authenticateCallback(code);
        res.status(200).send('Authenticated successfully. <a href="/settings">Go back</a>');
    } catch (error) {
        console.error(error);
        res.status(500).send('An error occurred while authenticating.');
    }
};


// Reports whether a saved Google token exists and can still be used.
exports.status = async (req, res) => {
    try {
        const auth = await authenticate();
        await auth.getAccessToken(); // refreshes the token if needed; throws if revoked/expired
        // A sign-in made before the app needed wider Drive access has to be done again.
        if (!config.googleTokenOk(config.get().google.token)) return res.json({authenticated: false, reason: 'scope'});
        res.json({authenticated: true});
    } catch (error) {
        res.json({authenticated: false});
    }
};

const {GITHUB_MESSAGES, LOGIN_MESSAGES} = require('../githubMessages');

// Reports whether this computer can push to the podcast feed repo on GitHub.
exports.githubStatus = async (req, res) => {
    try {
        const result = await checkPushAccess(config.get().feedRepo);
        if (!result.ok) console.error('GitHub check failed:', result.reason, result.detail || '');
        res.json({ok: result.ok, message: result.ok ? '' : GITHUB_MESSAGES[result.reason] || GITHUB_MESSAGES.other});
    } catch (error) {
        console.error(error);
        res.json({ok: false, message: GITHUB_MESSAGES.other});
    }
};
