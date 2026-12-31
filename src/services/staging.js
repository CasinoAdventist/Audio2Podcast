// Holds files that the browser starts sending as soon as they are chosen, before Upload is pressed.
// Each one is kept in a temporary folder until the upload uses it, the person chooses another file,
// the page is closed, or it has been left too long. Nothing here is ever sent to Google Drive.

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const DIR = path.join(os.tmpdir(), 'podcast-manager-staging');
const MAX_AGE_MS = 6 * 60 * 60 * 1000; // leftovers older than this are removed
const SWEEP_EVERY_MS = 10 * 60 * 1000;

const files = new Map(); // id -> {id, filepath, originalFilename, size, mimetype, kind, complete, inUse, touched}

const isId = id => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id);

function removeFile(filepath) {
    try { fs.unlinkSync(filepath); } catch (e) { /* already gone */ }
}

// Empties the folder (leftovers from an earlier run) and starts the regular clean-up.
function init() {
    try {
        fs.mkdirSync(DIR, {recursive: true});
        fs.readdirSync(DIR).forEach(n => removeFile(path.join(DIR, n)));
    } catch (e) { console.error('Could not prepare the temporary upload folder:', e.message); }
    const timer = setInterval(sweep, SWEEP_EVERY_MS);
    if (timer.unref) timer.unref();
}

function sweep(now = Date.now()) {
    for (const f of [...files.values()]) {
        if (!f.inUse && now - f.touched > MAX_AGE_MS) discard(f.id);
    }
}

function discard(id) {
    const f = files.get(id);
    if (!f) return false;
    files.delete(id);
    removeFile(f.filepath);
    return true;
}

// Receives one file as the raw request body. Calls done(error, info). If the browser gives up part way
// (another file chosen, page closed), the partial copy is deleted straight away.
function receive(req, {kind, originalFilename, mimetype, maxBytes}, done) {
    fs.mkdirSync(DIR, {recursive: true});
    const id = crypto.randomUUID();
    const filepath = path.join(DIR, id);
    const entry = {id, filepath, originalFilename, size: 0, mimetype, kind, complete: false, inUse: false, touched: Date.now()};
    files.set(id, entry);
    const out = fs.createWriteStream(filepath);
    let finished = false;
    const fail = (error) => {
        if (finished) return;
        finished = true;
        req.unpipe(out);
        out.destroy();
        discard(id);
        done(error);
    };
    req.on('data', chunk => {
        entry.size += chunk.length;
        entry.touched = Date.now();
        if (entry.size > maxBytes) {
            const error = new Error('too big');
            error.code = 'TOO_BIG';
            fail(error);
            req.resume();
        }
    });
    req.on('aborted', () => fail(new Error('cancelled')));
    req.on('close', () => { if (!req.complete) fail(new Error('cancelled')); });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => {
        if (finished) return;
        finished = true;
        entry.complete = true;
        entry.touched = Date.now();
        done(null, {id, size: entry.size});
    });
    req.pipe(out);
}

// The file for an id, shaped like a file from a normal form upload. null when it is not (or no longer) there.
function take(id, kind) {
    const f = files.get(id);
    if (!isId(id) || !f || !f.complete || f.kind !== kind) return null;
    f.inUse = true;
    return {filepath: f.filepath, originalFilename: f.originalFilename, size: f.size, mimetype: f.mimetype, stagedId: id};
}

function release(id) {
    const f = files.get(id);
    if (f) { f.inUse = false; f.touched = Date.now(); }
}

module.exports = {init, receive, take, release, discard, sweep, isId, files, DIR};
