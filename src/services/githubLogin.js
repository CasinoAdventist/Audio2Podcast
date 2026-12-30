// Saves a GitHub username + access token for the podcast feed repo only, after checking they work.
//
// How it is stored: in config/git-credentials (git's own "store" format, which is plain text, file
// mode 600 on Mac/Linux), and the feed repo's LOCAL git settings are pointed at that file. Nothing
// global on the computer is changed. The token is never logged, put on a command line, or sent
// back to the browser.

const fs = require('fs');
const path = require('path');
const simpleGit = require('simple-git');
const {checkPushAccess} = require('./githubService');

const CREDENTIALS_FILE = path.join(__dirname, '../../config/git-credentials');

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

/** Points the feed repo's own git settings at the credentials file (and nowhere else). */
async function useCredentialsFile(cwd, file) {
    const git = simpleGit(cwd);
    try {
        await git.raw(['config', '--local', '--unset-all', 'credential.helper']);
    } catch (error) { /* none set yet */ }
    // The empty value first tells git to ignore other saved logins, such as an old wrong one in the Mac keychain.
    await git.raw(['config', '--local', '--add', 'credential.helper', '']);
    await git.raw(['config', '--local', '--add', 'credential.helper', `store --file=${file.replace(/\\/g, '/')}`]);
}

async function removeCredentialsHelper(cwd) {
    try {
        await simpleGit(cwd).raw(['config', '--local', '--unset-all', 'credential.helper']);
    } catch (error) { /* nothing to remove */ }
}

/**
 * Verifies and saves a GitHub login for the feed repo.
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
async function connectWithToken(cwd, username, token, credentialsFile = CREDENTIALS_FILE) {
    const problem = validateLogin(username, token);
    if (problem) return {ok: false, reason: 'invalid-input', message: problem};
    username = username.trim();
    token = token.trim();

    if (!cwd || !fs.existsSync(cwd)) return {ok: false, reason: 'missing-folder'};
    const remote = await getGithubHttpsRemote(cwd);
    if (!remote.ok) return remote;

    const previous = fs.existsSync(credentialsFile) ? fs.readFileSync(credentialsFile) : null;
    try {
        fs.mkdirSync(path.dirname(credentialsFile), {recursive: true});
        const line = `https://${encodeURIComponent(username)}:${encodeURIComponent(token)}@github.com\n`;
        fs.writeFileSync(credentialsFile, line, {mode: 0o600});
        try { fs.chmodSync(credentialsFile, 0o600); } catch (error) { /* not supported on Windows */ }
        await useCredentialsFile(cwd, credentialsFile);

        const result = await checkPushAccess(cwd);
        if (!result.ok) {
            console.error('GitHub login check failed:', result.reason);
            throw Object.assign(new Error(result.reason), {reason: result.reason});
        }
        return {ok: true};
    } catch (error) {
        // Put things back how they were.
        if (previous) fs.writeFileSync(credentialsFile, previous, {mode: 0o600});
        else {
            try { fs.unlinkSync(credentialsFile); } catch (e) { /* already gone */ }
            await removeCredentialsHelper(cwd);
        }
        return {ok: false, reason: error.reason || 'other'};
    }
}

module.exports = {connectWithToken, validateLogin, CREDENTIALS_FILE};
