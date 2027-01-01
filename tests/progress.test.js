const {createReporter, friendlyError} = require('../src/progress');

describe('friendlyError', () => {
    test.each([
        [new Error('No token found. Please authenticate first.'), 'Connect to Google'],
        [new Error('invalid_grant'), 'Connect to Google'],
        [new Error('getaddrinfo ENOTFOUND www.googleapis.com'), 'internet connection'],
        [new Error('Error pushing changes: Authentication failed'), 'GitHub'],
        [new Error('The user\'s Drive storage quota has been exceeded'), 'full'],
        [new Error('something odd'), 'unexpected'],
    ])('explains %s', (error, expected) => {
        expect(friendlyError(error)).toContain(expected);
    });
});

describe('friendlyError wording before and after the upload', () => {
    const githubFailure = new Error('Error fetching changes: could not read Username (terminal prompts disabled)');
    test('does not claim the recording was uploaded when the failure came first', () => {
        expect(friendlyError(githubFailure)).toContain('nothing was uploaded');
        expect(friendlyError(githubFailure)).not.toContain('was uploaded, but');
    });
    test('says so when the recording was already uploaded', () => {
        expect(friendlyError(new Error('Error pushing changes: Authentication failed'), {uploaded: true})).toContain('was uploaded, but');
    });
});

describe('createReporter', () => {
    const makeRes = () => ({
        writeHead: jest.fn(),
        write: jest.fn(),
        end: jest.fn(),
        status: jest.fn().mockReturnThis(),
        send: jest.fn().mockReturnThis(),
    });

    test('streams one JSON line per event', () => {
        const res = makeRes();
        const report = createReporter(res, true);
        report.log('hello');
        report.progress(250);
        report.done('ok');
        expect(res.writeHead).toHaveBeenCalledTimes(1);
        expect(res.write.mock.calls.map(c => JSON.parse(c[0]))).toEqual([
            {type: 'log', message: 'hello'},
            {type: 'progress', percent: 100},
            {type: 'done', message: 'ok'},
        ]);
        expect(res.end).toHaveBeenCalled();
    });

    test('fail before streaming starts sends a plain 500', () => {
        const res = makeRes();
        createReporter(res, true).fail('bad');
        expect(res.status).toHaveBeenCalledWith(500);
        expect(res.send).toHaveBeenCalledWith('bad');
    });

    test('without streaming, only the final response is sent', () => {
        const res = makeRes();
        const report = createReporter(res, false);
        report.log('x');
        report.done('finished');
        expect(res.write).not.toHaveBeenCalled();
        expect(res.status).toHaveBeenCalledWith(200);
        expect(res.send).toHaveBeenCalledWith('finished');
    });
});
