// Downloads the podcast feed (the GitHub repo that holds rss_feed.xml) into the podcast folder,
// when that folder is not there yet. It never changes a folder that already has other files in it.

const fs = require('fs');
const path = require('path');
const config = require('../config');
const {gitFor} = require('./githubService');

// https://github.com/owner/repo or https://github.com/owner/repo.git (no passwords or extra parts in the address)
const URL_PATTERN = /^https:\/\/github\.com\/[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}?(?:\.git)?\/?$/;

const MESSAGES = {
    'no-address': 'The podcast feed address is not set. Enter it on this page (for example https://github.com/your-name/Podcast) and save.',
    'invalid-url': 'The podcast feed address should look like https://github.com/your-name/Podcast.',
    'not-empty': 'That folder already has other files in it, so nothing was downloaded and nothing was changed. Choose a new or empty folder.',
    'not-signed-in': 'GitHub did not accept the saved login, or cannot find the feed address. Check the address above and the GitHub username and access token below, then try again.',
    'not-found': 'GitHub cannot find that podcast feed, or this account is not allowed to see it. Check the address and the access token permissions.',
    'offline': 'GitHub could not be reached. Check this computer is online, then try again.',
    'git-missing': 'Git is not installed on this computer, so the podcast feed cannot be downloaded. Install Git (see the install guide) and try again.',
    'folder': 'The folder could not be created. Check the location is one you are allowed to write to.',
    'other': 'The podcast feed could not be downloaded. See the window that opened with the app for details.'
};

const validateUrl = url => (typeof url === 'string' && URL_PATTERN.test(url.trim()) ? null : 'invalid-url');

/** What is in the folder: 'missing', 'empty', 'feed' (already the podcast feed) or 'other' (has other files). */
function inspectFolder(folder) {
    let entries;
    try {
        if (!fs.statSync(folder).isDirectory()) return 'other';
        entries = fs.readdirSync(folder);
    } catch (error) {
        return error.code === 'ENOENT' ? 'missing' : 'other';
    }
    if (!entries.length) return 'empty';
    if (entries.includes('.git') || entries.includes('rss_feed.xml')) return 'feed';
    return 'other';
}

function classifyError(error) {
    const text = String(error?.message || error || '').toLowerCase();
    if (/spawn git|git: command not found|enoent.*git/.test(text)) return 'git-missing';
    if (/authentication failed|could not read username|terminal prompts disabled|permission denied|403|401|invalid credentials/.test(text)) return 'not-signed-in';
    if (/repository not found|not found|does not appear to be a git repository|could not read from remote/.test(text)) return 'not-found';
    if (/could not resolve host|unable to access|timed out|network|connection/.test(text)) return 'offline';
    return 'other';
}

const result = (ok, reason, extra = {}) => ({ok, reason, message: ok ? (extra.message || '') : MESSAGES[reason] || MESSAGES.other, ...extra});

/**
 * Downloads the feed into `folder` if it is missing or empty.
 * @returns {Promise<{ok: boolean, reason?: string, message: string, downloaded?: boolean}>}
 */
async function downloadFeed({url, folder, login}, clone = defaultClone) {
    url = typeof url === 'string' ? url.trim() : '';
    if (!url) return result(false, 'no-address');
    if (validateUrl(url)) return result(false, 'invalid-url');
    if (!folder) return result(false, 'folder');
    const state = inspectFolder(folder);
    if (state === 'feed') return result(true, undefined, {downloaded: false, message: 'The podcast feed is already in that folder.'});
    if (state === 'other') return result(false, 'not-empty');
    try {
        if (state === 'missing') fs.mkdirSync(path.dirname(folder), {recursive: true});
    } catch (error) {
        return result(false, 'folder');
    }
    try {
        await clone(url, folder, login);
    } catch (error) {
        console.error('Could not download the podcast feed:', String(error.message || error).replace(/github_pat_\w+|ghp_\w+/g, '***'));
        if (state === 'missing') { try { fs.rmSync(folder, {recursive: true, force: true}); } catch (e) { /* ignore */ } }
        return result(false, classifyError(error));
    }
    if (!fs.existsSync(path.join(folder, 'rss_feed.xml'))) {
        return result(true, undefined, {downloaded: true, message: 'Downloaded, but the feed file (rss_feed.xml) is not in it. Check this is the right address.'});
    }
    return result(true, undefined, {downloaded: true, message: 'The podcast feed was downloaded.'});
}

// Signed in with the same username and token the app uses for everything else (see githubService.gitFor).
async function defaultClone(url, folder, login) {
    const git = gitFor(undefined, login);
    await git.clone(url, folder);
}

/** Uses the saved settings. Used when the app starts, and by the Download button. */
async function downloadFromSettings(settings = config.get()) {
    const folder = config.feedFolder(settings);
    const outcome = await downloadFeed({url: config.feedRepoUrl(settings), folder, login: settings.github});
    // A blank folder setting now points at the suggested folder, so the rest of the app finds the feed.
    if (outcome.ok && !settings.feedRepo) config.update(c => { if (!c.feedRepo) c.feedRepo = folder; });
    return outcome;
}

/** True when the podcast folder is not there (or is empty) and an address is known to download it from. */
function needsDownload(settings = config.get()) {
    const state = inspectFolder(config.feedFolder(settings));
    return (state === 'missing' || state === 'empty') && !!config.feedRepoUrl(settings);
}

module.exports = {needsDownload, downloadFeed, downloadFromSettings, inspectFolder, validateUrl, classifyError, MESSAGES};
