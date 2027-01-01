jest.mock('../src/config', () => {
    const state = {feedRepo: '/old', feedBranch: 'main', utcOffset: '+10:00', driveFolderId: 'd',
        google: {clientId: 'cid', clientSecret: 'oldsecret', redirectUri: 'http://localhost:3000/cb', token: {a: 1}},
        github: {username: 'u', token: 'github_pat_oldoldoldoldoldold'}};
    return {state, get: () => state, update: fn => fn(state), masked: () => ({masked: true}),
        feedRepoUrl: () => 'https://github.com/u/Podcast', feedFolder: c => c.feedRepo || '/suggested'};
});
jest.mock('../src/services/feedDownload', () => ({
    ...jest.requireActual('../src/services/feedDownload'),
    needsDownload: jest.fn(() => false),
    downloadFeed: jest.fn()
}));
jest.mock('../src/services/githubLogin', () => ({connectWithToken: jest.fn()}));
const config = require('../src/config');
const feedDownload = require('../src/services/feedDownload');
const {connectWithToken} = require('../src/services/githubLogin');
const {save} = require('../src/controllers/settingsController');

const call = async body => {
    const res = {json: jest.fn(), status: jest.fn().mockReturnThis()};
    await save({headers: {host: 'localhost:3000'}, body}, res);
    return res;
};

test('blank or asterisk secrets keep the saved value', async () => {
    const res = await call({google: {clientSecret: '********'}, github: {token: ''}, feedRepo: '/new'});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: true}));
    expect(config.state.google.clientSecret).toBe('oldsecret');
    expect(config.state.github.token).toBe('github_pat_oldoldoldoldoldold');
    expect(config.state.feedRepo).toBe('/new');
    expect(config.state.google.token).toEqual({a: 1});
});

test('a new secret replaces the old one; a new Google client signs Google out', async () => {
    await call({google: {clientSecret: 'newsecret'}});
    expect(config.state.google.clientSecret).toBe('newsecret');
    expect(config.state.google.token).toBeNull();
});

test('refuses requests that do not come from this computer', async () => {
    const res = {json: jest.fn(), status: jest.fn().mockReturnThis()};
    await save({headers: {host: 'localhost:3000', origin: 'https://evil.example'}, body: {feedRepo: '/hack'}}, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(config.state.feedRepo).not.toBe('/hack');
});

test('rejects a bad token or time zone', async () => {
    expect((await call({github: {token: 'not a token'}})).json).toHaveBeenCalledWith(expect.objectContaining({ok: false}));
    expect((await call({utcOffset: 'abc'})).json).toHaveBeenCalledWith(expect.objectContaining({ok: false}));
});

test('a new GitHub token is checked with GitHub and reported if refused', async () => {
    connectWithToken.mockResolvedValueOnce({ok: false, reason: 'not-signed-in'});
    const res = await call({github: {username: 'bob', token: 'github_pat_newnewnewnewnewnew'}});
    expect(connectWithToken).toHaveBeenCalledWith(config.state.feedRepo, 'bob', 'github_pat_newnewnewnewnewnew');
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: false, message: expect.stringContaining('not saved')}));
});

test('a GitHub token that is accepted saves normally', async () => {
    connectWithToken.mockResolvedValueOnce({ok: true});
    const res = await call({github: {username: 'bob', token: 'github_pat_goodgoodgoodgoodgood'}});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: true}));
});

test('leaving the GitHub token alone does not contact GitHub', async () => {
    connectWithToken.mockClear();
    await call({github: {username: config.state.github.username, token: '********'}});
    expect(connectWithToken).not.toHaveBeenCalled();
});

test('the organisation name is saved, and a blank one keeps the saved name', async () => {
    await call({organisationName: '  Example Church '});
    expect(config.state.organisationName).toBe('Example Church');
    await call({organisationName: ''});
    expect(config.state.organisationName).toBe('Example Church');
});

test('an organisation name that is too long is refused', async () => {
    const res = await call({organisationName: 'x'.repeat(81)});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: false}));
    expect(config.state.organisationName).toBe('Example Church');
});

describe('describeFolder', () => {
    const fs = require('fs'); const os = require('os'); const path = require('path');
    const {describeFolder} = require('../src/controllers/settingsController');
    let dir;
    beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a2p-folder-')); });
    afterEach(() => fs.rmSync(dir, {recursive: true, force: true}));
    test('blank, missing, empty folder and real feed folder', () => {
        expect(describeFolder('').state).toBe('empty');
        expect(describeFolder(path.join(dir, 'nope')).state).toBe('missing');
        expect(describeFolder(dir).state).toBe('empty');
        fs.writeFileSync(path.join(dir, 'other.txt'), 'x');
        expect(describeFolder(dir).state).toBe('nofeed');
        fs.rmSync(path.join(dir, 'other.txt'));
        fs.writeFileSync(path.join(dir, 'rss_feed.xml'), '<rss/>');
        expect(describeFolder(dir).state).toBe('ok');
    });
});

test('saving downloads the podcast feed when the folder is missing, and stops with a plain message if that fails', async () => {
    feedDownload.needsDownload.mockReturnValueOnce(true);
    feedDownload.downloadFeed.mockResolvedValueOnce({ok: false, reason: 'offline', message: 'GitHub could not be reached.'});
    let res = await call({feedRepoUrl: 'https://github.com/u/Podcast'});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: false, message: expect.stringContaining('GitHub could not be reached.')}));
    expect(config.state.feedRepoUrl).toBe('https://github.com/u/Podcast');
    feedDownload.needsDownload.mockReturnValueOnce(true);
    feedDownload.downloadFeed.mockResolvedValueOnce({ok: true, message: 'The podcast feed was downloaded.'});
    res = await call({});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: true}));
});

test('a bad feed address is refused', async () => {
    const res = await call({feedRepoUrl: 'not an address'});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: false, message: expect.stringContaining('https://github.com/')}));
});
