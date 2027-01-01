// This file contains functions for interacting with the local Git repository.
// It includes methods for fetching the latest changes, committing updates, and pushing to GitHub.

const simpleGit = require('simple-git');
const config = require('../config');

/**
 * Git for the feed repo, signed in with the GitHub username + token from the Settings page.
 * The token is handed to git through environment variables for this one command only: it is never
 * written to a file git can see, never put on a command line, and never logged. If no token is
 * saved, git falls back to whatever sign-in this computer already has.
 */
function gitFor(cwd, login = config.get().github) {
    const git = simpleGit(cwd);
    const {username, token} = login;
    const env = {...process.env, GIT_TERMINAL_PROMPT: '0'};
    if (username && token) {
        Object.assign(env, {
            A2P_GIT_USER: username,
            A2P_GIT_TOKEN: token,
            GIT_CONFIG_COUNT: '2',
            // The empty value first makes git ignore other saved logins (such as an old one in the Mac keychain).
            GIT_CONFIG_KEY_0: 'credential.helper',
            GIT_CONFIG_VALUE_0: '',
            GIT_CONFIG_KEY_1: 'credential.helper',
            GIT_CONFIG_VALUE_1: '!f() { echo "username=$A2P_GIT_USER"; echo "password=$A2P_GIT_TOKEN"; }; f'
        });
    }
    return git.env(env);
}

const githubService = {
    fetchLatestChanges: async (cwd, branch = 'main') => {
        const git = gitFor(cwd);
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
        const git = gitFor(cwd);
        try {
            await git.add('.');
            const result = await git.commit(message);
            return result;
        } catch (error) {
            throw new Error(`Error committing changes: ${error.message}`);
        }
    },

    pushChanges: async cwd => {
        const git = gitFor(cwd);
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
        // gitFor never waits for a password prompt that nobody can see.
        const git = gitFor(cwd);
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

githubService.gitFor = gitFor;

module.exports = githubService;