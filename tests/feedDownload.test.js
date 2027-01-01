const fs = require('fs');
const os = require('os');
const path = require('path');
const {downloadFeed, inspectFolder, validateUrl, classifyError} = require('../src/services/feedDownload');

let dir;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2p-feed-')); });
afterEach(() => fs.rmSync(dir, {recursive: true, force: true}));

const URL = 'https://github.com/CasinoAdventist/Podcast';
// A pretend "git clone" that puts a feed file in the folder.
const fakeClone = jest.fn(async (url, folder) => { fs.mkdirSync(folder, {recursive: true}); fs.writeFileSync(path.join(folder, 'rss_feed.xml'), '<rss/>'); });
beforeEach(() => fakeClone.mockClear());

test('accepts normal GitHub addresses and refuses others', () => {
    expect(validateUrl(URL)).toBeNull();
    expect(validateUrl(URL + '.git')).toBeNull();
    expect(validateUrl('git@github.com:a/b.git')).toBe('invalid-url');
    expect(validateUrl('https://user:pw@github.com/a/b')).toBe('invalid-url');
    expect(validateUrl('https://evil.example/a/b')).toBe('invalid-url');
    expect(validateUrl('')).toBe('invalid-url');
});

test('creates the folder when it is missing, and downloads into it', async () => {
    const folder = path.join(dir, 'new', 'Podcast');
    const r = await downloadFeed({url: URL, folder, login: {username: 'u', token: 't'}}, fakeClone);
    expect(r).toMatchObject({ok: true, downloaded: true});
    expect(fs.existsSync(path.join(folder, 'rss_feed.xml'))).toBe(true);
});

test('downloads into an empty folder', async () => {
    const r = await downloadFeed({url: URL, folder: dir, login: {}}, fakeClone);
    expect(r.ok).toBe(true);
    expect(fakeClone).toHaveBeenCalledTimes(1);
});

test('never touches a folder that has other files, or already has the feed', async () => {
    fs.writeFileSync(path.join(dir, 'mine.txt'), 'keep me');
    let r = await downloadFeed({url: URL, folder: dir, login: {}}, fakeClone);
    expect(r).toMatchObject({ok: false, reason: 'not-empty'});
    fs.rmSync(path.join(dir, 'mine.txt'));
    fs.writeFileSync(path.join(dir, 'rss_feed.xml'), '<rss/>');
    r = await downloadFeed({url: URL, folder: dir, login: {}}, fakeClone);
    expect(r).toMatchObject({ok: true, downloaded: false});
    expect(fakeClone).not.toHaveBeenCalled();
});

test('a failed download explains why and removes a folder it created', async () => {
    const folder = path.join(dir, 'Podcast');
    const failing = async (u, f) => { fs.mkdirSync(f); throw new Error('fatal: Authentication failed for ' + u); };
    const r = await downloadFeed({url: URL, folder, login: {}}, failing);
    expect(r).toMatchObject({ok: false, reason: 'not-signed-in'});
    expect(fs.existsSync(folder)).toBe(false);
});

test('reports a missing address and a bad address', async () => {
    expect((await downloadFeed({url: '', folder: dir, login: {}}, fakeClone)).reason).toBe('no-address');
    expect((await downloadFeed({url: 'nonsense', folder: dir, login: {}}, fakeClone)).reason).toBe('invalid-url');
});

test('inspects folders and classifies errors', () => {
    expect(inspectFolder(path.join(dir, 'nope'))).toBe('missing');
    expect(inspectFolder(dir)).toBe('empty');
    expect(classifyError(new Error('Could not resolve host: github.com'))).toBe('offline');
    expect(classifyError(new Error('remote: Repository not found.'))).toBe('not-found');
    expect(classifyError(new Error('spawn git ENOENT'))).toBe('git-missing');
});
