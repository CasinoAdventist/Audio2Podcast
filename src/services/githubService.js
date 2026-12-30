// This file contains functions for interacting with the local Git repository.
// It includes methods for fetching the latest changes, committing updates, and pushing to GitHub.

const simpleGit = require('simple-git');

const githubService = {
    fetchLatestChanges: async (cwd, branch = 'main') => {
        const git = simpleGit(cwd);
        try {
            await git.checkout(branch);
            await git.reset('hard');
            const result = await git.pull();
            return result;
        } catch (error) {
            throw new Error(`Error fetching changes: ${error.message}`);
        }
    },

    commitChanges: async (cwd, message) => {
        const git = simpleGit(cwd);
        try {
            await git.add('.');
            const result = await git.commit(message);
            return result;
        } catch (error) {
            throw new Error(`Error committing changes: ${error.message}`);
        }
    },

    pushChanges: async cwd => {
        const git = simpleGit(cwd);
        try {
            const result = await git.push();
            return result;
        } catch (error) {
            throw new Error(`Error pushing changes: ${error.message}`);
        }
    }
};

/**
 * Safely checks that this computer can push to the feed repo, without changing anything.
 * Uses a dry-run push, which contacts GitHub and checks the saved sign-in.
 * @returns {Promise<{ok: boolean, reason?: string, detail?: string}>}
 *   reason is one of: 'missing-folder', 'not-signed-in', 'offline', 'not-found', 'other'.
 */
githubService.checkPushAccess = async cwd => {
    const fs = require('fs');
    if (!cwd || !fs.existsSync(cwd)) {
        return {ok: false, reason: 'missing-folder'};
    }
    try {
        // Never wait for a password prompt that nobody can see.
        const git = simpleGit(cwd).env({...process.env, GIT_TERMINAL_PROMPT: '0'});
        await git.raw(['push', '--dry-run']);
        return {ok: true};
    } catch (error) {
        const text = String(error.message || error).toLowerCase();
        let reason = 'other';
        if (/not a git repository/.test(text)) reason = 'missing-folder';
        else if (/authentication failed|could not read username|terminal prompts disabled|permission denied|403|401|invalid credentials/.test(text)) reason = 'not-signed-in';
        else if (/could not resolve host|unable to access|timed out|network/.test(text)) reason = 'offline';
        else if (/repository not found|not found|does not appear to be a git repository|could not read from remote/.test(text)) reason = 'not-found';
        return {ok: false, reason, detail: error.message};
    }
};

module.exports = githubService;