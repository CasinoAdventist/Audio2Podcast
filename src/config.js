// The app's one settings file: config/settings.json.
// It holds the podcast settings AND all Google and GitHub sign-in details. It is edited from the
// Settings page in the browser (http://localhost:3000/settings), and is never uploaded to GitHub
// (the whole "config" folder is git-ignored).
//
// If an older setup is found (config/app.json, google_app.json, token.json, git-credentials),
// its contents are copied into settings.json the first time the app runs, and the old files are
// then removed so no second copy of the secrets is left lying around.

const fs = require('fs');
const path = require('path');

// Google Drive access the app asks for: the whole Drive, so it can also see, name and share files that
// were put in the podcast folder by hand (the narrower "drive.file" only sees files the app made).
const GOOGLE_SCOPE = 'https://www.googleapis.com/auth/drive';
const DEFAULT_ORGANISATION = 'Casino Adventist';
const DEFAULT_REDIRECT = 'http://localhost:3000/api/auth/google/callback';

// Where the podcast feed folder is suggested to go: a "Podcast" folder inside the app's own folder.
// path.join gives the right separators for Mac and Windows.
const suggestedFeedRepo = () => path.join(__dirname, '..', 'Podcast');

const configDir = () => process.env.A2P_CONFIG_DIR || path.join(__dirname, '../config');
const settingsPath = () => path.join(configDir(), 'settings.json');
const legacyPaths = () => ({
    app: path.join(configDir(), 'app.json'),
    googleApp: path.join(configDir(), 'google_app.json'),
    token: path.join(configDir(), 'token.json'),
    gitCredentials: path.join(configDir(), 'git-credentials')
});

function defaults() {
    return {
        organisationName: DEFAULT_ORGANISATION,
        feedRepo: '',
        feedRepoUrl: '',
        feedBranch: 'main',
        utcOffset: '+10:00',
        driveFolderId: '',
        google: {clientId: '', clientSecret: '', redirectUri: DEFAULT_REDIRECT, token: null},
        github: {username: '', token: ''}
    };
}

const str = v => (typeof v === 'string' ? v.trim() : '');

/** True if a saved Google sign-in was made with the access the app needs now. */
const googleTokenOk = token => !!token && typeof token.scope === 'string' && token.scope.split(/\s+/).includes(GOOGLE_SCOPE);

/** Fills in anything missing so the rest of the app can rely on the shape. */
function normalize(raw) {
    const d = defaults();
    const r = raw && typeof raw === 'object' ? raw : {};
    const g = r.google && typeof r.google === 'object' ? r.google : {};
    const h = r.github && typeof r.github === 'object' ? r.github : {};
    return {
        organisationName: str(r.organisationName) || d.organisationName,
        feedRepo: str(r.feedRepo),
        feedRepoUrl: str(r.feedRepoUrl),
        feedBranch: str(r.feedBranch) || d.feedBranch,
        utcOffset: str(r.utcOffset) || d.utcOffset,
        driveFolderId: str(r.driveFolderId),
        google: {
            clientId: str(g.clientId),
            clientSecret: str(g.clientSecret),
            redirectUri: str(g.redirectUri) || d.google.redirectUri,
            token: g.token && typeof g.token === 'object' ? g.token : null
        },
        github: {username: str(h.username), token: str(h.token)}
    };
}

function readJson(file) {
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
        return null;
    }
}

/** Builds settings from the old separate files, or returns null if there are none. */
function readLegacy() {
    const p = legacyPaths();
    const found = Object.values(p).filter(f => fs.existsSync(f));
    if (!found.length) return null;

    const raw = defaults();
    const app = readJson(p.app);
    if (app) {
        for (const k of ['feedRepo', 'feedBranch', 'utcOffset', 'driveFolderId']) {
            if (typeof app[k] === 'string') raw[k] = app[k];
        }
    }
    const gApp = readJson(p.googleApp);
    const client = gApp && (gApp.installed || gApp.web);
    if (client) {
        raw.google.clientId = client.client_id || '';
        raw.google.clientSecret = client.client_secret || '';
        if (Array.isArray(client.redirect_uris) && client.redirect_uris[0]) raw.google.redirectUri = client.redirect_uris[0];
    }
    const token = readJson(p.token);
    if (token) raw.google.token = token;
    try {
        // git "store" format: https://username:token@github.com
        const line = fs.readFileSync(p.gitCredentials, 'utf8').split(/\r?\n/).find(Boolean);
        const u = line && new URL(line);
        if (u && u.hostname === 'github.com') {
            raw.github.username = decodeURIComponent(u.username);
            raw.github.token = decodeURIComponent(u.password);
        }
    } catch (error) { /* no saved GitHub login */ }
    return {settings: normalize(raw), files: found};
}

function writeSettings(settings) {
    fs.mkdirSync(configDir(), {recursive: true});
    const file = settingsPath();
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 4) + '\n', {mode: 0o600});
    fs.renameSync(tmp, file);
    try { fs.chmodSync(file, 0o600); } catch (error) { /* not supported on Windows */ }
}

/** Current settings. Read fresh each time, so changes made on the Settings page apply at once. */
function get() {
    const file = settingsPath();
    if (fs.existsSync(file)) {
        const raw = readJson(file);
        if (raw) return normalize(raw);
        // Unreadable: keep the broken copy for someone to look at, and carry on with a fresh file.
        try { fs.renameSync(file, `${file}.broken-${Date.now()}`); } catch (error) { /* ignore */ }
        console.error('config/settings.json could not be read, so it was set aside and a new one will be used.');
    }
    const legacy = readLegacy();
    if (!legacy) return normalize({});
    try {
        writeSettings(legacy.settings);
        if (readJson(file)) {
            for (const f of legacy.files) { try { fs.unlinkSync(f); } catch (error) { /* ignore */ } }
            console.log('Moved your old settings into config/settings.json.');
        }
    } catch (error) {
        console.error('Could not create config/settings.json yet; using the old settings files for now.');
    }
    return legacy.settings;
}

/** Changes settings: pass a function that edits the settings object. Saves and returns the result. */
function update(editFn) {
    const settings = get();
    editFn(settings);
    const clean = normalize(settings);
    writeSettings(clean);
    return clean;
}

const mask = s => (s ? '********' : '');

/** What the browser is allowed to see: secrets are only ever shown as asterisks. */
function masked(settings = get()) {
    return {
        organisationName: settings.organisationName,
        suggestedFeedRepo: suggestedFeedRepo(),
        feedRepo: settings.feedRepo,
        feedRepoUrl: settings.feedRepoUrl,
        suggestedFeedRepoUrl: settings.github.username ? `https://github.com/${settings.github.username}/Podcast` : '',
        feedBranch: settings.feedBranch,
        utcOffset: settings.utcOffset,
        driveFolderId: settings.driveFolderId,
        google: {
            clientId: settings.google.clientId,
            clientSecretMasked: mask(settings.google.clientSecret),
            hasClientSecret: !!settings.google.clientSecret,
            redirectUri: settings.google.redirectUri,
            signedIn: googleTokenOk(settings.google.token),
            needsNewSignIn: !!settings.google.token && !googleTokenOk(settings.google.token)
        },
        github: {
            username: settings.github.username,
            tokenMasked: mask(settings.github.token),
            hasToken: !!settings.github.token
        }
    };
}

/** The GitHub address of the podcast feed: the one saved, or a guess from the GitHub username. */
const feedRepoUrl = (settings = get()) => settings.feedRepoUrl || (settings.github.username ? `https://github.com/${settings.github.username}/Podcast` : '');
const feedFolder = (settings = get()) => settings.feedRepo || suggestedFeedRepo();

module.exports = {get, update, masked, feedRepoUrl, feedFolder, settingsPath, googleTokenOk, GOOGLE_SCOPE, DEFAULT_REDIRECT, DEFAULT_ORGANISATION};
