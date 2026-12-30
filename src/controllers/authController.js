// FILE: /node-audio-upload-app/node-audio-upload-app/src/controllers/fileController.js

const { checkPushAccess } = require('../services/githubService');
const appConfig = require('../../config/app.json');
const { authenticate, authenticateCallback, generateAuthUrl } = require('../services/googleDriveService');

exports.authenticate = async (req, res) => {
    try {
        try {
            // Check if authenticated with Google Drive.
            await authenticate();
            res.status(200).send('Already authenticated.');
        }
        catch (error) {
            // Not authenticated, redirect to Google OAuth.
            const redirectUrl = await generateAuthUrl();
            res.redirect(redirectUrl);
        }
    } catch (error) {
        console.error(error);
        res.status(500).send(error.message);
    }
};
exports.authenticateCallback = async (req, res) => {
    try {
        const { code } = req.query;
        await authenticateCallback(code);
        res.status(200).send('Authenticated successfully. <a href="/">Go back</a>');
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
    'missing-folder': 'The podcast folder was not found on this computer. Check "feedRepo" in config/app.json and that the Podcast repo has been cloned there.',
    'not-signed-in': 'This computer is not signed in to GitHub. When Terminal asks, enter your GitHub username and the access token (not your password). See the setup steps.',
    'offline': 'GitHub could not be reached. Check this computer is online.',
    'not-found': 'GitHub says it cannot find the Podcast repo, or this account is not allowed to use it. Check the repo address and the access token permissions.',
    'other': 'GitHub did not accept the check. See the Terminal window for details.'
};

// Reports whether this computer can push to the podcast feed repo on GitHub.
exports.githubStatus = async (req, res) => {
    try {
        const result = await checkPushAccess(appConfig.feedRepo);
        if (!result.ok) console.error('GitHub check failed:', result.reason, result.detail || '');
        res.json({ok: result.ok, message: result.ok ? '' : GITHUB_MESSAGES[result.reason] || GITHUB_MESSAGES.other});
    } catch (error) {
        console.error(error);
        res.json({ok: false, message: GITHUB_MESSAGES.other});
    }
};
