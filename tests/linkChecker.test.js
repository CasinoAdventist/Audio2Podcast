const {checkLink, extractDriveId} = require('../src/services/linkChecker');

const response = ({status = 200, type = 'audio/mpeg', body = '', url = 'https://drive.usercontent.google.com/x'} = {}) => ({
    status,
    url,
    headers: {get: name => (name.toLowerCase() === 'content-type' ? type : null)},
    text: async () => body,
    body: {cancel: async () => {}},
});

describe('extractDriveId', () => {
    test.each([
        ['https://drive.google.com/uc?id=1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_', '1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_'],
        ['https://drive.google.com/file/d/1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_/view?usp=sharing', '1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_'],
    ])('finds the id in %s', (url, id) => expect(extractDriveId(url)).toBe(id));

    test('ignores other sites and plain http', () => {
        expect(extractDriveId('https://evil.example/uc?id=1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_')).toBeNull();
        expect(extractDriveId('http://drive.google.com/uc?id=1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_')).toBeNull();
        expect(extractDriveId('not a url')).toBeNull();
    });
});

describe('checkLink', () => {
    const url = 'https://drive.google.com/uc?id=1PEI0CD4k93t-FzIi7zdj8NuzQUV271S_';

    test('does not fetch non-Drive links', async () => {
        const fetchImpl = jest.fn();
        const result = await checkLink('https://example.com/a.mp3', 'audio', fetchImpl);
        expect(result.ok).toBeNull();
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    test('audio file is ok', async () => {
        expect(await checkLink(url, 'audio', async () => response({status: 206}))).toEqual({ok: true});
    });

    test('pdf file is ok', async () => {
        expect(await checkLink(url, 'pdf', async () => response({type: 'application/pdf'}))).toEqual({ok: true});
    });

    test('deleted file', async () => {
        const r = await checkLink(url, 'audio', async () => response({status: 404, type: 'text/html'}));
        expect(r.ok).toBe(false);
        expect(r.message).toMatch(/gone/);
    });

    test('private file (sign-in redirect)', async () => {
        const r = await checkLink(url, 'audio', async () => response({type: 'text/html', url: 'https://accounts.google.com/signin'}));
        expect(r.message).toMatch(/private/);
    });

    test('virus-scan warning page', async () => {
        const r = await checkLink(url, 'audio', async () => response({type: 'text/html; charset=utf-8', body: '<html>Google Drive can\'t scan this file for viruses. Download anyway</html>'}));
        expect(r.ok).toBe(false);
        expect(r.message).toMatch(/podcast apps/);
    });

    test('wrong kind of file', async () => {
        const r = await checkLink(url, 'audio', async () => response({type: 'image/png'}));
        expect(r.ok).toBe(false);
    });

    test('network failure', async () => {
        const r = await checkLink(url, 'audio', async () => { throw new Error('ENOTFOUND'); });
        expect(r.message).toMatch(/online/);
    });
});
