// Reads the length of an audio file that is already in Google Drive, without downloading all of it.
//
// ffprobe (the tool the app already uses for local files) is pointed at a tiny web server that runs
// only on this computer, for a few seconds. That server asks Google Drive for just the pieces of the
// file ffprobe wants (the start, and often the end), adding the Google sign-in. It listens on
// 127.0.0.1 only, on a random port, and is shut down as soon as the length is known.

const http = require('http');
const axios = require('axios');
const {execFile} = require('child_process');

const DRIVE_FILES = 'https://www.googleapis.com/drive/v3/files';

function ffprobePath() {
    return require('@ffprobe-installer/ffprobe').path;
}

/**
 * @param {string} accessToken Google access token
 * @param {string} fileId Drive file id
 * @param {{driveFilesUrl?: string, ffprobe?: string}} [options] (for tests)
 * @returns {Promise<number>} duration in seconds
 */
async function getDriveAudioDuration(accessToken, fileId, options = {}) {
    const base = options.driveFilesUrl || DRIVE_FILES;
    const server = http.createServer(async (req, res) => {
        try {
            const headers = {Authorization: `Bearer ${accessToken}`};
            if (req.headers.range) headers.Range = req.headers.range;
            const upstream = await axios.get(`${base}/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, {
                headers, responseType: 'stream', validateStatus: () => true, decompress: false,
                maxRedirects: 5, method: req.method === 'HEAD' ? 'head' : 'get'
            });
            const out = {};
            for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
                if (upstream.headers[h]) out[h] = upstream.headers[h];
            }
            res.writeHead(upstream.status, out);
            upstream.data.on('error', () => res.destroy());
            res.on('close', () => upstream.data.destroy());
            upstream.data.pipe(res);
        } catch (error) {
            res.destroy();
        }
    });
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    try {
        const url = `http://127.0.0.1:${server.address().port}/audio`;
        const stdout = await new Promise((resolve, reject) => {
            execFile(options.ffprobe || ffprobePath(),
                ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'format=duration', '-of', 'json', url],
                {timeout: 60000, maxBuffer: 1024 * 1024},
                (error, out) => (error ? reject(error) : resolve(out)));
        });
        const seconds = parseFloat(JSON.parse(stdout).format?.duration);
        if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('duration not found');
        return seconds;
    } finally {
        if (server.closeAllConnections) server.closeAllConnections();
        server.close();
    }
}

module.exports = {getDriveAudioDuration};
