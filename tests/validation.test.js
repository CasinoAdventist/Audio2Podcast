const V = require('../public/validation');

describe('validateAudioFile', () => {
    test.each(['talk.mp3', 'talk.M4A', 'talk.mp4'])('accepts %s', name => {
        expect(V.validateAudioFile(name, 1000, undefined)).toBeNull();
    });

    test.each(['talk.wav', 'talk.FLAC'])('rejects %s with advice to export as MP3 or M4A', name => {
        expect(V.validateAudioFile(name, 1000)).toMatch(/export the recording as MP3 or M4A first/);
    });

    test('rejects other types, and files over the limit', () => {
        expect(V.validateAudioFile('talk.ogg', 1000)).toMatch(/MP3 or M4A/);
        expect(V.validateAudioFile('talk.mp3', 501 * 1048576)).toMatch(/too big/);
    });
});

describe('validateResourceFile', () => {
    test('allows any file name up to 100 MB', () => {
        expect(V.validateResourceFile('notes.docx', 5)).toBeNull();
        expect(V.validateResourceFile('archive.zip', 100 * 1048576)).toBeNull();
        expect(V.validateResourceFile('noextension', 5)).toBeNull();
    });
    test('rejects over 100 MB', () => {
        expect(V.validateResourceFile('big.zip', 100 * 1048576 + 1)).toMatch(/limit 100 MB/);
    });
});

describe('validateDescription link sentence', () => {
    const old = 'Please view the <a href="https://drive.google.com/file/d/A/view">presentation slides on Google Drive</a> or view the <a href="https://drive.google.com/uc?id=A">PDF directly here</a>.';
    const current = 'Please view the <a href="https://drive.google.com/file/d/A/view">presentation resources on Google Drive</a> or download the <a href="https://drive.google.com/uc?id=A">file directly here</a>.';
    test.each([old, current])('is not counted or rejected', sentence => {
        expect(V.validateDescription('q'.repeat(500) + ' ' + sentence).ok).toBe(true);
    });
});
