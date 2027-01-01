const fs = require('fs');
const os = require('os');
const path = require('path');

let dir;
let config;
beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2p-config-'));
    process.env.A2P_CONFIG_DIR = dir;
    jest.resetModules();
    config = require('../src/config');
});
afterEach(() => {
    delete process.env.A2P_CONFIG_DIR;
    fs.rmSync(dir, {recursive: true, force: true});
});

const write = (name, data) => fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));

test('gives sensible defaults when nothing is saved', () => {
    const c = config.get();
    expect(c.feedBranch).toBe('main');
    expect(c.google.redirectUri).toBe(config.DEFAULT_REDIRECT);
    expect(c.google.token).toBeNull();
    expect(c.driveFolderId).toBe('');
    expect(c.google.clientId).toBe('');
    expect(c.github.username).toBe('');
});

test('moves the old separate files into settings.json and removes them', () => {
    write('app.json', {feedRepo: '/feed', feedBranch: 'main', utcOffset: '+11:00', driveFolderId: 'F1'});
    write('google_app.json', {installed: {client_id: 'cid', client_secret: 'csec', redirect_uris: ['http://localhost:3000/x']}});
    write('token.json', {access_token: 'a', refresh_token: 'r'});
    write('git-credentials', 'https://User-1:github_pat_abc%2Bdef@github.com\n');

    const c = config.get();
    expect(c.feedRepo).toBe('/feed');
    expect(c.utcOffset).toBe('+11:00');
    expect(c.driveFolderId).toBe('F1');
    expect(c.google).toEqual({clientId: 'cid', clientSecret: 'csec', redirectUri: 'http://localhost:3000/x', token: {access_token: 'a', refresh_token: 'r'}});
    expect(c.github).toEqual({username: 'User-1', token: 'github_pat_abc+def'});

    expect(fs.existsSync(path.join(dir, 'settings.json'))).toBe(true);
    for (const f of ['app.json', 'google_app.json', 'token.json', 'git-credentials']) {
        expect(fs.existsSync(path.join(dir, f))).toBe(false);
    }
    expect(config.get().github.username).toBe('User-1');
});

test('update saves and keeps other values', () => {
    config.update(c => { c.github.token = 'secret-token-value-123'; });
    config.update(c => { c.feedRepo = '/x'; });
    const c = config.get();
    expect(c.github.token).toBe('secret-token-value-123');
    expect(c.feedRepo).toBe('/x');
});

test('masked view only ever shows asterisks for secrets', () => {
    config.update(c => {
        c.google.clientSecret = 'GOCSPX-supersecretvalue';
        c.google.token = {refresh_token: 'refresh-secret', scope: 'https://www.googleapis.com/auth/drive'};
        c.github = {username: 'u', token: 'github_pat_supersecrettoken'};
    });
    const m = config.masked();
    const text = JSON.stringify(m);
    expect(text).not.toMatch(/supersecret|refresh-secret/);
    expect(m.google.clientSecretMasked).toBe('********');
    expect(m.github.tokenMasked).toBe('********');
    expect(m.google.signedIn).toBe(true);
});

test('a broken settings file is set aside, not overwritten', () => {
    write('settings.json', '{ not json');
    jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(config.get().feedBranch).toBe('main');
    expect(fs.readdirSync(dir).some(f => f.startsWith('settings.json.broken-'))).toBe(true);
});

test('a Google sign-in made with the old narrow access needs signing in again', () => {
    const old = {access_token: 'a', scope: 'https://www.googleapis.com/auth/drive.file'};
    const current = {access_token: 'a', scope: 'https://www.googleapis.com/auth/drive'};
    expect(config.googleTokenOk(old)).toBe(false);
    expect(config.googleTokenOk(current)).toBe(true);
    expect(config.googleTokenOk(null)).toBe(false);

    config.update(c => { c.google.token = old; });
    expect(config.masked().google).toEqual(expect.objectContaining({signedIn: false, needsNewSignIn: true}));
    config.update(c => { c.google.token = current; });
    expect(config.masked().google).toEqual(expect.objectContaining({signedIn: true, needsNewSignIn: false}));
});

test('the organisation name defaults to Casino Adventist, also for an older settings file without it', () => {
    expect(config.get().organisationName).toBe('Casino Adventist');
    write('settings.json', {feedRepo: '/x'});
    expect(config.get().organisationName).toBe('Casino Adventist');
    expect(config.masked().organisationName).toBe('Casino Adventist');
});

test('a saved organisation name is kept in settings.json', () => {
    config.update(c => { c.organisationName = '  Example Church  '; });
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).organisationName).toBe('Example Church');
    expect(config.get().organisationName).toBe('Example Church');
});
