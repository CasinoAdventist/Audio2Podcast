// This file contains functions for interacting with Google Drive, including authentication, uploading files, and sharing links.

const {google} = require('googleapis');
const fs = require('fs');
const path = require('path');
const {OAuth2Client} = require('google-auth-library');

// Load client secrets from a local file.
const CREDENTIALS_PATH = path.join(__dirname, '../../config/google_app.json');
const TOKEN_PATH = path.join(__dirname, '../../config/token.json');

// Google Drive folder (Casino) that audio and resource files are uploaded into.
// Order of preference: driveFolderId in config/app.json, then the DRIVE_FOLDER_ID
// environment variable, then the original Casino folder (kept so existing setups keep working).
function configuredFolderId() {
    try {
        const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../config/app.json')));
        if (cfg && typeof cfg.driveFolderId === 'string' && cfg.driveFolderId.trim()) return cfg.driveFolderId.trim();
    } catch (e) { /* no config file or unreadable: fall through */ }
    return null;
}
const DRIVE_FOLDER_ID = configuredFolderId() || process.env.DRIVE_FOLDER_ID || '1vKpgtToyNjGj6pD8hH04NF3fFlV21JHZ';

async function authenticate() {
    const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
    const {client_secret, client_id, redirect_uris} = credentials.installed;
    const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

    // Check if we have previously stored a token.
    if (fs.existsSync(TOKEN_PATH)) {
        const token = fs.readFileSync(TOKEN_PATH);
        oAuth2Client.setCredentials(JSON.parse(token));
    } else {
        throw new Error('No token found. Please authenticate first.');
    }

    return oAuth2Client;
}

async function generateAuthUrl() {
    const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
    const {client_secret, client_id, redirect_uris} = credentials.installed;
    const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

    const authUrl = oAuth2Client.generateAuthUrl({
        access_type: 'offline',
        scope: ['https://www.googleapis.com/auth/drive.file']
    });

    return authUrl;
}

async function authenticateCallback(code) {
    const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH));
    const {client_secret, client_id, redirect_uris} = credentials.installed;
    const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);

    const token = await oAuth2Client.getToken(code);
    oAuth2Client.setCredentials(token.tokens);

    // Store the token to disk for later program executions
    fs.writeFileSync(TOKEN_PATH, JSON.stringify(token.tokens));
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
        parents: [DRIVE_FOLDER_ID]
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
        parents: [DRIVE_FOLDER_ID]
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
            q: `name = '${safe}' and '${DRIVE_FOLDER_ID}' in parents and trashed = false`,
            fields: 'files(id, name)',
            pageSize: 10
        });
        return (res.data.files || []).map(f => ({id: f.id, name: f.name}));
    } catch (error) {
        throw new Error('Error looking in Google Drive: ' + error.message);
    }
}

module.exports = {
    authenticate,
    findFilesByName,
    generateAuthUrl,
    authenticateCallback,
    uploadFile,
    shareFile,
    uploadPdf,
    sharePdf
};
