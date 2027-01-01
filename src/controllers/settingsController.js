// The Settings page's data: shows the saved settings with secrets hidden, and saves changes.

const fs = require('fs');
const path = require('path');
const config = require('../config');
const {parseOffset} = require('../../public/validation');
const {isLocalRequest, isLocalOrigin} = require('../localOnly');
const {connectWithToken} = require('../services/githubLogin');
const {LOGIN_MESSAGES} = require('../githubMessages');

const OFFSET_PATTERN = /^(?:UTC)?[+-]\d{1,2}(?::?\d{2})?$/i;

exports.get = (req, res) => {
    res.json(config.masked());
};

/** Looks at a folder on this computer and says whether it holds the podcast feed (rss_feed.xml). */
function describeFolder(folder) {
    const dir = typeof folder === 'string' ? folder.trim() : '';
    if (!dir) return {state: 'empty', message: ''};
    let isDir = false;
    try { isDir = fs.statSync(dir).isDirectory(); } catch (error) { /* not there */ }
    if (!isDir) return {state: 'missing', message: 'Folder not found. Check the location, and that the podcast feed was downloaded there.'};
    if (!fs.existsSync(path.join(dir, 'rss_feed.xml'))) return {state: 'nofeed', message: 'The folder exists, but the feed file (rss_feed.xml) is not in it. Check this is the downloaded podcast feed folder.'};
    return {state: 'ok', message: 'Folder found, and the feed file is there.'};
}
exports.describeFolder = describeFolder;

exports.checkFolder = (req, res) => {
    if (!isLocalRequest(req)) return res.status(403).json({state: 'empty', message: ''});
    res.json(describeFolder(req.query.path));
};

/**
 * Saves changes. Only the fields sent are changed. A secret left empty (or sent back as the hidden
 * "****" text) keeps the saved value, so it only changes when something new is typed in.
 */
exports.save = async (req, res) => {
    if (!isLocalRequest(req) || !isLocalOrigin(req)) {
        return res.status(403).json({ok: false, message: 'This request was refused because it did not come from this page.'});
    }
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const google = body.google && typeof body.google === 'object' ? body.google : {};
    const github = body.github && typeof body.github === 'object' ? body.github : {};
    const text = v => (typeof v === 'string' ? v.trim() : undefined);
    // A value the person typed (not blank, not the asterisk placeholder).
    const secret = v => { const t = text(v); return t && !t.includes('*') ? t : undefined; };

    const organisationName = text(body.organisationName);
    if (organisationName && (organisationName.length > 80 || /[\u0000-\u001f]/.test(organisationName))) {
        return res.json({ok: false, message: 'The organisation name should be on one line and no longer than 80 characters.'});
    }
    const feedBranch = text(body.feedBranch);
    const utcOffset = text(body.utcOffset);
    if (utcOffset && (!OFFSET_PATTERN.test(utcOffset) || Math.abs(parseOffset(utcOffset)) > 14 * 60)) {
        return res.json({ok: false, message: 'The time zone should look like +10:00 (hours ahead of UTC).'});
    }
    const redirectUri = text(google.redirectUri);
    if (redirectUri && !/^https?:\/\//i.test(redirectUri)) {
        return res.json({ok: false, message: 'The Google redirect address should start with http:// or https://.'});
    }
    const username = text(github.username);
    if (username && (username.includes('@') || /[^A-Za-z0-9-]/.test(username))) {
        return res.json({ok: false, message: 'Use your GitHub username (letters, numbers and dashes), not your email address.'});
    }
    const ghToken = secret(github.token);
    if (ghToken && !/^[A-Za-z0-9_-]{20,255}$/.test(ghToken)) {
        return res.json({ok: false, message: 'That does not look like a GitHub access token. It is a long code that starts with "github_pat_" or "ghp_".'});
    }

    try {
        config.update(c => {
            const oldClient = `${c.google.clientId}|${c.google.clientSecret}`;
            if (organisationName) c.organisationName = organisationName;
            if (text(body.feedRepo) !== undefined) c.feedRepo = text(body.feedRepo);
            if (feedBranch) c.feedBranch = feedBranch;
            if (utcOffset) c.utcOffset = utcOffset;
            if (text(body.driveFolderId) !== undefined) c.driveFolderId = text(body.driveFolderId);
            if (text(google.clientId) !== undefined) c.google.clientId = text(google.clientId);
            if (secret(google.clientSecret)) c.google.clientSecret = secret(google.clientSecret);
            if (redirectUri) c.google.redirectUri = redirectUri;
            // A sign-in made with a different Google app no longer works, so ask to sign in again.
            if (`${c.google.clientId}|${c.google.clientSecret}` !== oldClient) c.google.token = null;
            if (google.signOut === true) c.google.token = null;
            if (github.signOut === true) c.github.token = '';
        });

        // A new GitHub username or token is checked with GitHub before it is kept (and undone if it fails).
        const current = config.get().github;
        const newToken = ghToken || current.token;
        const newUser = username !== undefined && username !== '' ? username : current.username;
        if (newToken && newUser && (ghToken || newUser !== current.username)) {
            const result = await connectWithToken(config.get().feedRepo, newUser, newToken);
            if (!result.ok) {
                const why = result.message || LOGIN_MESSAGES[result.reason] || LOGIN_MESSAGES.other;
                return res.json({ok: false, message: `The GitHub login was not saved. ${why} (Your other changes were saved.)`});
            }
        } else if (username !== undefined && !ghToken) {
            config.update(c => { c.github.username = username; });
        }
        res.json({ok: true, settings: config.masked()});
    } catch (error) {
        console.error('Could not save settings:', error.message);
        res.json({ok: false, message: 'The settings could not be saved. Check the "config" folder can be written to.'});
    }
};
