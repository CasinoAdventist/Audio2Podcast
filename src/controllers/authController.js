// FILE: /node-audio-upload-app/node-audio-upload-app/src/controllers/fileController.js

const { checkPushAccess } = require('../services/githubService');
const { connectWithToken } = require('../services/githubLogin');
const config = require('../config');
const { authenticate, authenticateCallback, generateAuthUrl } = require('../services/googleDriveService');

const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

exports.authenticate = async (req, res) => {
    try {
        try {
            // Check if authenticated with Google Drive (unless asked to sign in again).
            if (req.query.force) throw new Error('Signing in again.');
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
        res.json({authenticated: true});
    } catch (error) {
        res.json({authenticated: false});
    }
};

const GITHUB_MESSAGES = {
    'missing-folder': 'The podcast folder was not found on this computer. Check the podcast folder on the Settings page (/settings) and that the Podcast repo has been cloned there.',
    'not-signed-in': 'This computer is not signed in to GitHub. When Terminal asks, enter your GitHub username and the access token (not your password). See the setup steps.',
    'offline': 'GitHub could not be reached. Check this computer is online.',
    'not-found': 'GitHub says it cannot find the Podcast repo, or this account is not allowed to use it. Check the repo address and the access token permissions.',
    'other': 'GitHub did not accept the check. See the Terminal window for details.'
};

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

const LOGIN_MESSAGES = {
    'missing-folder': GITHUB_MESSAGES['missing-folder'],
    'no-remote': 'The podcast folder is not linked to GitHub. Clone the Podcast repo again with its https address.',
    'not-https': 'The podcast folder was cloned with an ssh address, which does not use access tokens. Clone it again using the https address (https://github.com/...).',
    'not-github': 'The podcast folder does not point at github.com, so the login was not saved. Nothing was sent anywhere.',
    'not-signed-in': 'GitHub did not accept that username and token. Check you typed your GitHub username (not your email), that the token has not expired, and that it has "Contents: Read and write" access to the Podcast repo.',
    'offline': GITHUB_MESSAGES['offline'],
    'not-found': 'GitHub cannot find the Podcast repo with that login. Check the token was given access to the Podcast repo.',
    'other': 'The login could not be checked. See the Terminal window for details.'
};

const {isLocalRequest, isLocalOrigin} = require('../localOnly');

// Verifies and saves a GitHub username + access token for the podcast feed repo.
exports.githubLogin = async (req, res) => {
    // Only the person at this computer, using this page, may save a login.
    if (!isLocalRequest(req) || !isLocalOrigin(req)) {
        return res.status(403).json({ok: false, message: 'This request was refused because it did not come from this page.'});
    }
    try {
        const {username, token} = req.body || {};
        const result = await connectWithToken(config.get().feedRepo, username, token);
        if (result.ok) return res.json({ok: true});
        res.json({ok: false, message: result.message || LOGIN_MESSAGES[result.reason] || LOGIN_MESSAGES.other});
    } catch (error) {
        console.error('GitHub login failed unexpectedly.');
        res.json({ok: false, message: LOGIN_MESSAGES.other});
    }
};
