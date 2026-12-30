// Saves a GitHub username + access token for the podcast feed repo, after checking they work.
//
// How it is stored: in config/settings.json (the app's one settings file; file mode 600 on
// Mac/Linux, and never uploaded to GitHub). When the app talks to GitHub it hands the token to git
// for that one command only (see githubService.gitFor). The token is never logged, put on a
// command line, or sent back to the browser.

const fs = require('fs');
const simpleGit = require('simple-git');
const config = require('../config');
const {checkPushAccess} = require('./githubService');

const USERNAME_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,255}$/;

/** Returns a plain-English problem with the details typed in, or null if they look fine. */
function validateLogin(username, token) {
    if (typeof username !== 'string' || typeof token !== 'string') {
        return 'Please enter both your GitHub username and your access token.';
    }
    username = username.trim();
    token = token.trim();
    if (!username || !token) {
        return 'Please enter both your GitHub username and your access token.';
    }
    if (username.includes('@')) {
        return 'Use your GitHub username (it has no @ in it), not your email address.';
    }
    if (!USERNAME_PATTERN.test(username)) {
        return 'That does not look like a GitHub username. It can only contain letters, numbers and dashes.';
    }
    if (!TOKEN_PATTERN.test(token)) {
        return 'That does not look like an access token. It is a long code that starts with "github_pat_" or "ghp_". Your normal GitHub password will not work here.';
    }
    return null;
}

/** Finds the feed repo's "origin" address and checks it is a normal https GitHub address. */
async function getGithubHttpsRemote(cwd) {
    let url;
    try {
        url = (await simpleGit(cwd).raw(['remote', 'get-url', 'origin'])).trim();
    } catch (error) {
        return {ok: false, reason: 'no-remote'};
    }
    let parsed;
    try {
        parsed = new URL(url);
    } catch (error) {
        return {ok: false, reason: 'not-https'};
    }
    if (parsed.protocol !== 'https:') return {ok: false, reason: 'not-https'};
    if (parsed.hostname.toLowerCase() !== 'github.com') return {ok: false, reason: 'not-github'};
    return {ok: true};
}

/**
 * Verifies and saves a GitHub login for the feed repo.
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
async function connectWithToken(cwd, username, token) {
    const problem = validateLogin(username, token);
    if (problem) return {ok: false, reason: 'invalid-input', message: problem};
    username = username.trim();
    token = token.trim();

    if (!cwd || !fs.existsSync(cwd)) return {ok: false, reason: 'missing-folder'};
    const remote = await getGithubHttpsRemote(cwd);
    if (!remote.ok) return remote;

    const previous = config.get().github;
    try {
        config.update(c => { c.github = {username, token}; });
        const result = await checkPushAccess(cwd);
        if (!result.ok) {
            console.error('GitHub login check failed:', result.reason);
            throw Object.assign(new Error(result.reason), {reason: result.reason});
        }
        return {ok: true};
    } catch (error) {
        // Put things back how they were.
        try { config.update(c => { c.github = previous; }); } catch (e) { /* ignore */ }
        return {ok: false, reason: error.reason || 'other'};
    }
}

module.exports = {connectWithToken, validateLogin};
