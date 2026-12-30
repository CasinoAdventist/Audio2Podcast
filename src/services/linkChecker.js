// Checks that a Google Drive link for an episode's audio or resources really works, from this computer.
// Only Google Drive addresses are fetched, so this cannot be used to make the app visit other sites.

const ALLOWED_HOSTS = new Set(['drive.google.com', 'docs.google.com', 'drive.usercontent.google.com']);
const TIMEOUT_MS = 12000;

/** Pulls the Drive file ID out of the link forms the app and Google use, or returns null. */
function extractDriveId(url) {
    let parsed;
    try {
        parsed = new URL(url);
    } catch (error) {
        return null;
    }
    if (parsed.protocol !== 'https:' || !ALLOWED_HOSTS.has(parsed.hostname)) return null;
    const fromPath = parsed.pathname.match(/\/d\/([A-Za-z0-9_-]{10,})/);
    const id = fromPath ? fromPath[1] : parsed.searchParams.get('id');
    return id && /^[A-Za-z0-9_-]{10,}$/.test(id) ? id : null;
}

const problem = message => ({ok: false, message});

/**
 * Checks one link.
 * @param {string} url
 * @param {'audio'|'resource'} kind what the file should be
 * @param {Function} fetchImpl injected for tests
 * @returns {Promise<{ok: boolean, message?: string}>}
 */
async function checkLink(url, kind = 'audio', fetchImpl = fetch) {
    const id = extractDriveId(url);
    if (!id) {
        return {ok: null, message: 'This link is not a Google Drive link, so it was not checked.'};
    }
    // Always test the direct-download form, which is what podcast apps use.
    const direct = `https://drive.google.com/uc?export=download&id=${id}`;
    let res;
    try {
        res = await fetchImpl(direct, {
            headers: {Range: 'bytes=0-1023'},
            redirect: 'follow',
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
    } catch (error) {
        const why = error?.name === 'TimeoutError' ? 'Google Drive did not answer in time' : (error?.cause?.code || error?.message || 'unknown reason');
        return {ok: null, message: `Could not reach Google Drive to check this link (${why}). Check this computer is online. The link itself may still be fine.`};
    }

    const type = (res.headers.get('content-type') || '').toLowerCase();
    const finalHost = (() => { try { return new URL(res.url).hostname; } catch (e) { return ''; } })();

    if (res.status === 404) {
        await res.body?.cancel?.();
        return problem('The file is gone from Google Drive (it may have been deleted or moved to the bin).');
    }
    if (res.status === 429) {
        await res.body?.cancel?.();
        return problem('Google is limiting requests right now, so this could not be checked. Try again in a few minutes.');
    }
    if (finalHost === 'accounts.google.com' || res.status === 401 || res.status === 403) {
        await res.body?.cancel?.();
        return problem('The file is private. In Google Drive, set sharing to "Anyone with the link can view".');
    }

    if (type.startsWith('text/html')) {
        const page = (await res.text()).slice(0, 30000).toLowerCase();
        if (page.includes('sign in') || page.includes('accounts.google.com')) {
            return problem('The file is private. In Google Drive, set sharing to "Anyone with the link can view".');
        }
        if (page.includes('virus') || page.includes('download anyway') || page.includes('too large')) {
            return problem('Google shows a warning page instead of the file (usually because it is very large). It opens in a browser, but podcast apps cannot play it.');
        }
        if (page.includes('not found') || page.includes('does not exist')) {
            return problem('The file is gone from Google Drive (it may have been deleted).');
        }
        return problem(`Google Drive returned a web page instead of the file (code ${res.status}, from ${finalHost || 'unknown'}).`);
    }

    if (res.status >= 400) {
        await res.body?.cancel?.();
        return problem(`Google Drive refused the request (code ${res.status}).`);
    }

    await res.body?.cancel?.();
    // A resource can be any kind of file, so only a web page (handled above) counts as wrong.
    const looksRight = kind === 'audio'
        ? type.startsWith('audio/') || type.includes('octet-stream') || type.includes('mpeg') || type.includes('mp4')
        : true;
    if (!looksRight) {
        return problem(`The link works but the file is not the right kind (${type || 'unknown type'}).`);
    }
    return {ok: true};
}

module.exports = {checkLink, extractDriveId};
