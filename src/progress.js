// Progress reporting for the upload page, plus plain-English explanations of errors.

/**
 * Creates a reporter that streams progress to the browser as one JSON object per line.
 * When streaming is off (older callers and tests) every method does nothing, except
 * done() and fail(), which send an ordinary response.
 */
function createReporter(res, stream) {
    let started = false;
    const write = obj => {
        if (!stream) return;
        if (!started) {
            started = true;
            res.writeHead(200, {'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache'});
        }
        res.write(JSON.stringify(obj) + '\n');
    };
    return {
        log: message => write({type: 'log', message}),
        progress: percent => write({type: 'progress', percent: Math.max(0, Math.min(100, Math.round(percent)))}),
        done: message => {
            if (!stream) return res.status(200).send(message);
            write({type: 'done', message});
            res.end();
        },
        fail: message => {
            if (!stream || !started) {
                return res.status(500).send(message);
            }
            write({type: 'error', message});
            res.end();
        }
    };
}

/**
 * Turns a technical error into a short explanation a non-technical person can act on.
 * `uploaded` says whether the recording had already reached Google Drive when the error happened,
 * so the message never claims something was uploaded when it was not.
 * The full error is still printed in the Terminal window for troubleshooting.
 */
function friendlyError(error, {uploaded = false} = {}) {
    const text = `${error?.code || ''} ${error?.message || error || ''}`.toLowerCase();
    const has = (...words) => words.some(w => text.includes(w));

    if (has('no token found', 'invalid_grant', 'invalid credentials', 'invalid_client', 'unauthorized_client', 'token has been expired', 'login required') || has('401')) {
        return 'Google no longer recognises the sign-in. Open Settings and click "Connect to Google", sign in with the Casino Google account, then try again.';
    }
    if (has('enotfound', 'etimedout', 'econnreset', 'econnrefused', 'eai_again', 'socket hang up', 'network', 'could not resolve host', 'unable to access')) {
        return 'The internet connection dropped, or Google or GitHub could not be reached. Check this computer is online, then try again.';
    }
    if (has('storagequotaexceeded', 'storage quota', 'quota')) {
        return 'The Casino Google Drive is full. Free up some space in Google Drive, then try again.';
    }
    if (has('file not found', 'notfound') && has('drive', 'parents', 'file')) {
        return 'The Google Drive folder for the recordings could not be found, or the signed-in account is not allowed to use it. Check the folder is shared with the Casino Google account.';
    }
    if (has('insufficient permissions', 'insufficientpermissions', 'forbidden', '403')) {
        return 'Google would not allow this. The signed-in account may not have permission to add files to the recordings folder.';
    }
    if (has('authentication failed', 'permission denied', 'could not read username', 'terminal prompts disabled', 'repository not found', 'access denied')) {
        return uploaded
            ? 'The recording was uploaded, but GitHub would not accept the podcast update because this computer is not signed in to GitHub. The GitHub access token may be missing or have expired. Open Settings to fix it.'
            : 'GitHub would not accept this computer\'s sign-in, so nothing was uploaded. The GitHub access token may be missing or have expired. Open Settings to fix it, then try again.';
    }
    if (has('non-fast-forward', 'rejected', 'fetch first', 'merge conflict', 'conflict')) {
        return 'The podcast list on GitHub was changed by someone else while this was running. Nothing was lost. Wait a minute and try again.';
    }
    if (has('error fetching changes', 'error committing', 'error pushing')) {
        return uploaded
            ? 'The recording was uploaded, but updating the podcast list on GitHub failed. Check the podcast folder on this computer and your GitHub sign-in, then try again.'
            : 'The latest podcast list could not be fetched from GitHub, so nothing was uploaded. Check the podcast folder and your GitHub sign-in on the Settings page, then try again.';
    }
    if (has('settings.json', 'enoent')) {
        return 'A setup file or folder is missing on this computer (the "config" folder or the podcast folder). Open the Settings page to check.';
    }
    if (has('audio conversion failed', 'ffmpeg')) {
        return 'The audio file could not be converted to MP3. Check it plays normally on this computer, or export it as MP3 or M4A yourself and try again.';
    }
    if (has('ffprobe', 'duration', 'invalid data')) {
        return 'The audio file could not be read. Check it is a normal audio recording and try again.';
    }
    return 'Something unexpected went wrong. Nothing more was done after this point. Please try again, and if it keeps happening, tell whoever looks after the app. The technical details are in the Terminal window.';
}

module.exports = {createReporter, friendlyError};
