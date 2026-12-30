jest.mock('../src/config', () => {
    const state = {feedRepo: '/old', feedBranch: 'main', utcOffset: '+10:00', driveFolderId: 'd',
        google: {clientId: 'cid', clientSecret: 'oldsecret', redirectUri: 'http://localhost:3000/cb', token: {a: 1}},
        github: {username: 'u', token: 'github_pat_oldoldoldoldoldold'}};
    return {state, get: () => state, update: fn => fn(state), masked: () => ({masked: true})};
});
const config = require('../src/config');
const {save} = require('../src/controllers/settingsController');

const call = body => {
    const res = {json: jest.fn(), status: jest.fn().mockReturnThis()};
    save({headers: {host: 'localhost:3000'}, body}, res);
    return res;
};

test('blank or asterisk secrets keep the saved value', () => {
    const res = call({google: {clientSecret: '********'}, github: {token: ''}, feedRepo: '/new'});
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ok: true}));
    expect(config.state.google.clientSecret).toBe('oldsecret');
    expect(config.state.github.token).toBe('github_pat_oldoldoldoldoldold');
    expect(config.state.feedRepo).toBe('/new');
    expect(config.state.google.token).toEqual({a: 1});
});

test('a new secret replaces the old one; a new Google client signs Google out', () => {
    call({google: {clientSecret: 'newsecret'}, github: {token: 'github_pat_newnewnewnewnewnew'}});
    expect(config.state.google.clientSecret).toBe('newsecret');
    expect(config.state.github.token).toBe('github_pat_newnewnewnewnewnew');
    expect(config.state.google.token).toBeNull();
});

test('refuses requests that do not come from this computer', () => {
    const res = {json: jest.fn(), status: jest.fn().mockReturnThis()};
    save({headers: {host: 'localhost:3000', origin: 'https://evil.example'}, body: {feedRepo: '/hack'}}, res);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(config.state.feedRepo).not.toBe('/hack');
});

test('rejects a bad token or time zone', () => {
    expect(call({github: {token: 'not a token'}}).json).toHaveBeenCalledWith(expect.objectContaining({ok: false}));
    expect(call({utcOffset: 'abc'}).json).toHaveBeenCalledWith(expect.objectContaining({ok: false}));
});
