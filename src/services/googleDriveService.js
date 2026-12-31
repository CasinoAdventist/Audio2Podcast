// This file contains functions for interacting with Google Drive, including authentication, uploading files, and sharing links.

const {google} = require('googleapis');
const fs = require('fs');
const {OAuth2Client} = require('google-auth-library');

const config = require('../config');

// Google Drive folder that audio and resource files are uploaded into (set on the Settings page).
function driveFolderId() {
    const id = config.get().driveFolderId || process.env.DRIVE_FOLDER_ID;
    if (!id) throw new Error('No Google Drive folder is set. Open the Settings page and fill in the Drive folder ID.');
    return id;
}

/** A Google sign-in client built from the Google details on the Settings page. */
function newClient() {
    const {clientId, clientSecret, redirectUri} = config.get().google;
    if (!clientId || !clientSecret) {
        throw new Error('The Google client ID and secret are not set. Open the Settings page and fill them in.');
    }
    return new google.auth.OAuth2(clientId, clientSecret, redirectUri);
}

// The Google sign-in client is kept between uploads, so the short-lived access token it has already
// refreshed is reused instead of asking Google for a new one every time. A new client is made when the
// Google details or the saved sign-in change.
let cachedClient = null;
function resetClientCache() {
    cachedClient = null;
}

async function authenticate() {
    const settings = config.get().google;
    const token = settings.token;
    if (!token) throw new Error('No token found. Please authenticate first.');
    const key = JSON.stringify([settings.clientId, settings.clientSecret, settings.redirectUri, token]);
    if (cachedClient && cachedClient.key === key) return cachedClient.client;

    const oAuth2Client = newClient();
    oAuth2Client.setCredentials(token);
    cachedClient = {key, client: oAuth2Client};
    return oAuth2Client;
}

async function generateAuthUrl() {
    return newClient().generateAuthUrl({
        access_type: 'offline',
        // Always ask, so Google hands back a fresh long-lasting token when signing in again.
        prompt: 'consent',
        scope: [config.GOOGLE_SCOPE]
    });
}

async function authenticateCallback(code) {
    const oAuth2Client = newClient();
    const token = await oAuth2Client.getToken(code);
    oAuth2Client.setCredentials(token.tokens);

    // Keep the token in the settings file for later program executions
    config.update(c => { c.google.token = token.tokens; });
}

/**
 * Uploads a file to Google Drive.
 * @param {OAuth2Client} auth
 * @param {String} filePath
 * @param {String} fileName
 * @param {(bytesSent: number) => void} [onProgress] Optional callback with the bytes uploaded so far.
 * @returns file ID
 */
async function uploadFile(auth, filePath, fileName, onProgress, mimeType = 'audio/mpeg') {
    const drive = google.drive({version: 'v3', auth});
    const fileMetadata = {
        name: fileName,
        mimeType,
        parents: [driveFolderId()]
    };
    const media = {
        mimeType,
        body: fs.createReadStream(filePath)
    };

    try {
        const params = {
            requestBody: fileMetadata,
            media: media
        };
        const response = onProgress
            ? await drive.files.create(params, {onUploadProgress: evt => onProgress(evt.bytesRead)})
            : await drive.files.create(params);
        return response.data.id;
    } catch (error) {
        throw new Error('Error uploading file: ' + error.message);
    }
}

/**
 * Uploads a presentation resource (any file; a PDF by default) to Google Drive.
 * @param {OAuth2Client} auth
 * @param {String} filePath
 * @param {String} fileName
 * @param {(bytesSent: number) => void} [onProgress] Optional callback with the bytes uploaded so far.
 * @returns file ID
 */
async function uploadPdf(auth, filePath, fileName, onProgress, mimeType = 'application/pdf') {
    const drive = google.drive({version: 'v3', auth});
    const fileMetadata = {
        name: fileName,
        mimeType,
        parents: [driveFolderId()]
    };
    const media = {
        mimeType,
        body: fs.createReadStream(filePath)
    };

    try {
        const params = {
            requestBody: fileMetadata,
            media: media
        };
        const response = onProgress
            ? await drive.files.create(params, {onUploadProgress: evt => onProgress(evt.bytesRead)})
            : await drive.files.create(params);
        return response.data.id;
    } catch (error) {
        throw new Error('Error uploading PDF: ' + error.message);
    }
}

/**
 * Sets sharing permissions on a PDF and returns viewer and direct download links.
 * @param {OAuth2Client} auth
 * @param {String} fileId
 * @returns {{ viewerLink: string, directLink: string }}
 */
async function sharePdf(auth, fileId) {
    const drive = google.drive({version: 'v3', auth});
    const permission = {
        type: 'anyone',
        role: 'reader'
    };

    try {
        await drive.permissions.create({
            resource: permission,
            fileId: fileId
        });
        return {
            viewerLink: `https://drive.google.com/file/d/${fileId}/view?usp=sharing`,
            directLink: `https://drive.google.com/uc?id=${fileId}`
        };
    } catch (error) {
        throw new Error('Error sharing PDF: ' + error.message);
    }
}

/**
 * Sets the sharing settings to public, anyone with the link can view.
 * @param {OAuth2Client} auth
 * @param {*} fileId
 * @returns The raw download link.
 */
async function shareFile(auth, fileId) {
    const drive = google.drive({version: 'v3', auth});
    const permission = {
        type: 'anyone',
        role: 'reader'
    };

    try {
        await drive.permissions.create({
            resource: permission,
            fileId: fileId
        });
        return `https://drive.google.com/uc?id=${fileId}`;
    } catch (error) {
        throw new Error('Error sharing file: ' + error.message);
    }
}

/**
 * Finds files in the podcast Drive folder that have exactly this name (never lists the bin).
 * @returns {Promise<Array<{id: string, name: string}>>}
 */
async function findFilesByName(auth, name) {
    const drive = google.drive({version: 'v3', auth});
    const safe = String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    try {
        const res = await drive.files.list({
            q: `name = '${safe}' and '${driveFolderId()}' in parents and trashed = false`,
            fields: 'files(id, name, size)',
            pageSize: 10
        });
        return (res.data.files || []).map(f => ({id: f.id, name: f.name, size: Number(f.size) || 0}));
    } catch (error) {
        throw new Error('Error looking in Google Drive: ' + error.message);
    }
}

/**
 * Looks up a recording by its id and checks it is in the podcast Drive folder (and not in the bin) and
 * has a supported audio extension, for example one that was uploaded by hand.
 * @returns {Promise<{id: string, name: string, size: number}|null>}
 */
async function getAudioInFolder(auth, id) {
    const drive = google.drive({version: 'v3', auth});
    try {
        const res = await drive.files.get({fileId: id, fields: 'id, name, size, parents, trashed', supportsAllDrives: true});
        const f = res.data || {};
        if (f.trashed || !Array.isArray(f.parents) || !f.parents.includes(driveFolderId())) return null;
        if (!/\.(mp3|m4a|mp4)$/i.test(f.name || '')) return null;
        return {id: f.id, name: f.name, size: Number(f.size) || 0};
    } catch (error) {
        return null;
    }
}

/**
 * Looks up the names the given files have in Google Drive. A file that cannot be read is left out.
 * @returns {Promise<Object<string, string>>} file id -> file name
 */
async function getFileNames(auth, ids) {
    const drive = google.drive({version: 'v3', auth});
    const names = {};
    await Promise.all(ids.map(async id => {
        try {
            const res = await drive.files.get({fileId: id, fields: 'name', supportsAllDrives: true});
            if (res.data && res.data.name) names[id] = res.data.name;
        } catch (error) { /* not readable: leave it out */ }
    }));
    return names;
}

module.exports = {
    authenticate,
    resetClientCache,
    getFileNames,
    findFilesByName,
    getAudioInFolder,
    generateAuthUrl,
    authenticateCallback,
    uploadFile,
    shareFile,
    uploadPdf,
    sharePdf
};
