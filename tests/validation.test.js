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
        expect(V.validateAudioFile('talk.mp3', 1025 * 1048576)).toMatch(/too big \(limit 1 GB\).*uploaded manually/);
        expect(V.validateAudioFile('talk.mp3', 1024 * 1048576)).toBeNull();
    });
});

describe('validateResourceFile', () => {
    test('allows any file name up to 1 GB', () => {
        expect(V.validateResourceFile('notes.docx', 5)).toBeNull();
        expect(V.validateResourceFile('archive.zip', 100 * 1048576)).toBeNull();
        expect(V.validateResourceFile('noextension', 5)).toBeNull();
    });
    test('rejects over 1 GB', () => {
        expect(V.validateResourceFile('big.zip', 1024 * 1048576 + 1)).toMatch(/limit 1 GB/);
    });
});

describe('validateDescription link sentence', () => {
    const old = 'Please view the <a href="https://drive.google.com/file/d/A/view">presentation slides on Google Drive</a> or view the <a href="https://drive.google.com/uc?id=A">PDF directly here</a>.';
    const current = 'Please view the <a href="https://drive.google.com/file/d/A/view">presentation resources on Google Drive</a> or download the <a href="https://drive.google.com/uc?id=A">file directly here</a>.';
    test.each([old, current])('is not counted or rejected', sentence => {
        expect(V.validateDescription('q'.repeat(500) + ' ' + sentence).ok).toBe(true);
    });
});

describe('speaker and title length', () => {
    test('60 characters are allowed, 61 are not', () => {
        expect(V.validateSpeaker('a'.repeat(60)).ok).toBe(true);
        expect(V.validateSpeaker('a'.repeat(61)).error).toMatch(/60 characters or fewer/);
        expect(V.validateTitle('b'.repeat(60)).ok).toBe(true);
        expect(V.validateTitle('b'.repeat(61)).error).toMatch(/60 characters or fewer/);
    });
});
