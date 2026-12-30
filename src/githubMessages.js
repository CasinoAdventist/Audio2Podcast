// Plain-English explanations for GitHub problems, shared by the main page and the Settings page.

const GITHUB_MESSAGES = {
    'missing-folder': 'The podcast folder was not found on this computer. Check the podcast folder on the Settings page (/settings) and that the Podcast repo has been cloned there.',
    'not-signed-in': 'This computer is not signed in to GitHub. When Terminal asks, enter your GitHub username and the access token (not your password). See the setup steps.',
    'offline': 'GitHub could not be reached. Check this computer is online.',
    'not-found': 'GitHub says it cannot find the Podcast repo, or this account is not allowed to use it. Check the repo address and the access token permissions.',
    'other': 'GitHub did not accept the check. See the Terminal window for details.'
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

module.exports = {GITHUB_MESSAGES, LOGIN_MESSAGES};
