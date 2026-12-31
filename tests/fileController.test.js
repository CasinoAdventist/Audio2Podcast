// Tests for pure functions and mocked endpoint logic in fileController

jest.mock('../src/services/googleDriveService');
jest.mock('../src/services/githubService');
jest.mock('get-audio-duration');
jest.mock('../src/services/driveDuration');
jest.mock('../src/feed');
jest.mock('formidable');
jest.mock('../src/config', () => ({
    get: () => ({feedRepo: '/feed', feedBranch: 'main', google: {token: {}}}),
    googleTokenOk: jest.fn(() => true)
}));
const config = require('../src/config');

const formidable = require('formidable');
const googleDriveService = require('../src/services/googleDriveService');
const githubService = require('../src/services/githubService');
const { getAudioDurationInSeconds } = require('get-audio-duration');
const { Feed } = require('../src/feed');
const driveDuration = require('../src/services/driveDuration');

const { combinePath } = require('../src/controllers/fileController');

describe('combinePath', () => {
    test('joins two path segments', () => {
        expect(combinePath('/a/b', 'c.xml')).toBe('/a/b/c.xml');
    });

    test('removes trailing slash from first path', () => {
        expect(combinePath('/a/b/', 'c.xml')).toBe('/a/b/c.xml');
    });

    test('removes leading slash from second path', () => {
        expect(combinePath('/a/b', '/c.xml')).toBe('/a/b/c.xml');
    });

    test('handles both slashes present', () => {
        expect(combinePath('/repo/', '/feed.xml')).toBe('/repo/feed.xml');
    });

    test('handles no slashes between segments', () => {
        expect(combinePath('C:\\repo', 'rss_feed.xml')).toBe('C:\\repo/rss_feed.xml');
    });
});

describe('processRequest (via uploadAudio integration)', () => {
    let mockRes;

    beforeEach(() => {
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
        };

        googleDriveService.authenticate.mockResolvedValue({});
        googleDriveService.uploadFile.mockResolvedValue('audio-file-id');
        googleDriveService.shareFile.mockResolvedValue('https://drive.google.com/uc?id=audio-file-id');
        googleDriveService.uploadPdf.mockResolvedValue('pdf-file-id');
        googleDriveService.sharePdf.mockResolvedValue({
            viewerLink: 'https://drive.google.com/file/d/pdf-file-id/view?usp=sharing',
            directLink: 'https://drive.google.com/uc?id=pdf-file-id',
        });

        githubService.fetchLatestChanges.mockResolvedValue();
        githubService.commitChanges.mockResolvedValue();
        githubService.pushChanges.mockResolvedValue();

        getAudioDurationInSeconds.mockResolvedValue(3600);

        const mockFeedInstance = {
            addEpisode: jest.fn().mockResolvedValue(),
        };
        Feed.fromFile.mockReturnValue(mockFeedInstance);
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('returns 400 when speaker is missing', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        const audioFile = { size: 1000, filepath: '/tmp/audio.mp3' };
        await processRequest(mockRes, audioFile, '', 'Title', 'Desc');
        expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    test('returns 400 when title is missing', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        const audioFile = { size: 1000, filepath: '/tmp/audio.mp3' };
        await processRequest(mockRes, audioFile, 'Speaker', '', 'Desc');
        expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    test('returns 400 when audio file is missing', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, null, 'Speaker', 'Title', 'Desc');
        expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    test('uploads audio and returns 200 on success', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        const audioFile = { size: 5000000, filepath: '/tmp/audio.mp3' };
        await processRequest(mockRes, audioFile, 'John', 'Sermon', 'Description');

        expect(googleDriveService.uploadFile).toHaveBeenCalled();
        expect(googleDriveService.shareFile).toHaveBeenCalledWith({}, 'audio-file-id');
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    test('uploads PDF when provided and appends links to description', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        const audioFile = { size: 5000000, filepath: '/tmp/audio.mp3' };
        const pdfFile = { filepath: '/tmp/slides.pdf' };
        await processRequest(mockRes, audioFile, 'John', 'Sermon', 'Base description.', pdfFile);

        expect(googleDriveService.uploadPdf).toHaveBeenCalled();
        expect(googleDriveService.sharePdf).toHaveBeenCalledWith({}, 'pdf-file-id');

        // Verify the episode was created with HTML description containing PDF links
        const feedInstance = Feed.fromFile.mock.results[0].value;
        const addedEpisode = feedInstance.addEpisode.mock.calls[0][0];
        expect(addedEpisode.description).toContain('presentation resources on Google Drive');
        expect(addedEpisode.description).toContain('pdf-file-id');
    });

    test('does not upload PDF when not provided', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        const audioFile = { size: 5000000, filepath: '/tmp/audio.mp3' };
        await processRequest(mockRes, audioFile, 'John', 'Sermon', 'No PDF.');

        expect(googleDriveService.uploadPdf).not.toHaveBeenCalled();
    });

    test('description is plain text when no PDF provided', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        const audioFile = { size: 5000000, filepath: '/tmp/audio.mp3' };
        await processRequest(mockRes, audioFile, 'John', 'Sermon', 'Plain desc.');

        const feedInstance = Feed.fromFile.mock.results[0].value;
        const addedEpisode = feedInstance.addEpisode.mock.calls[0][0];
        expect(addedEpisode.description).toBe('Plain desc.');
    });
});

describe('listEntries', () => {
    let mockReq;
    let mockRes;

    beforeEach(() => {
        mockReq = {};
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
        };
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('returns JSON list of episodes', async () => {
        const mockEpisodes = [
            { guid: 'g1', title: 'T1', description: 'D1', pubDate: 'P1', enclosureUrl: 'U1', duration: '60' }
        ];
        const mockFeedInstance = { getEpisodes: jest.fn().mockResolvedValue(mockEpisodes) };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { listEntries } = require('../src/controllers/fileController');
        await listEntries(mockReq, mockRes);

        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(mockRes.json).toHaveBeenCalledWith(mockEpisodes);
    });

    test('returns 500 on error', async () => {
        Feed.fromFile.mockImplementation(() => {
            throw new Error('File not found');
        });

        const { listEntries } = require('../src/controllers/fileController');
        await listEntries(mockReq, mockRes);

        expect(mockRes.status).toHaveBeenCalledWith(500);
    });
});

describe('processUpdate', () => {
    let mockRes;

    beforeEach(() => {
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
        };

        googleDriveService.authenticate.mockResolvedValue({});
        googleDriveService.uploadPdf.mockResolvedValue('edit-pdf-id');
        googleDriveService.sharePdf.mockResolvedValue({
            viewerLink: 'https://drive.google.com/file/d/edit-pdf-id/view?usp=sharing',
            directLink: 'https://drive.google.com/uc?id=edit-pdf-id',
        });

        githubService.fetchLatestChanges.mockResolvedValue();
        githubService.commitChanges.mockResolvedValue();
        githubService.pushChanges.mockResolvedValue();
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('returns 400 when no fields provided', async () => {
        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'some-guid', undefined, undefined, null);
        expect(mockRes.status).toHaveBeenCalledWith(400);
    });

    test('updates entry and returns 200 on success', async () => {
        const mockFeedInstance = { updateEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'abc-123', 'New Title', 'New Desc', null);

        expect(mockFeedInstance.updateEpisode).toHaveBeenCalledWith('abc-123', {
            title: 'New Title',
            description: 'New Desc',
            pubDate: undefined,
        });
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    test('returns 404 when episode not found', async () => {
        const mockFeedInstance = {
            updateEpisode: jest.fn().mockRejectedValue(new Error('Episode with GUID abc not found.')),
        };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'abc', 'X', 'Y', null);

        expect(mockRes.status).toHaveBeenCalledWith(404);
    });

    test('uploads PDF when provided and appends links to description', async () => {
        const mockFeedInstance = { updateEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { processUpdate } = require('../src/controllers/fileController');
        const pdfFile = { filepath: '/tmp/slides.pdf' };
        await processUpdate(mockRes, 'abc-123', 'My Title', 'Existing description.', pdfFile);

        expect(googleDriveService.uploadPdf).toHaveBeenCalled();
        expect(googleDriveService.sharePdf).toHaveBeenCalledWith({}, 'edit-pdf-id');

        const updateCall = mockFeedInstance.updateEpisode.mock.calls[0];
        const updatedDescription = updateCall[1].description;
        expect(updatedDescription).toContain('Existing description.');
        expect(updatedDescription).toContain('presentation resources on Google Drive');
        expect(updatedDescription).toContain('edit-pdf-id');
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    test('builds description from PDF links alone when description is empty', async () => {
        const mockFeedInstance = { updateEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { processUpdate } = require('../src/controllers/fileController');
        const pdfFile = { filepath: '/tmp/slides.pdf' };
        await processUpdate(mockRes, 'abc-123', 'My Title', '', pdfFile);

        const updateCall = mockFeedInstance.updateEpisode.mock.calls[0];
        const updatedDescription = updateCall[1].description;
        expect(updatedDescription).not.toMatch(/^\s/);
        expect(updatedDescription).toContain('presentation resources on Google Drive');
    });

    test('does not upload PDF when not provided', async () => {
        const mockFeedInstance = { updateEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'abc-123', 'Title', 'Desc', null);

        expect(googleDriveService.uploadPdf).not.toHaveBeenCalled();
    });

    test('updates pubDate when provided', async () => {
        const mockFeedInstance = { updateEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);

        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'abc-123', 'Title', 'Desc', null, '2025-01-06T10:00');

        expect(mockFeedInstance.updateEpisode).toHaveBeenCalledWith('abc-123', {
            title: 'Title',
            description: 'Desc',
            pubDate: 'Mon, 06 Jan 2025 10:00:00 +1000',
        });
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    test('returns 400 when no fields provided (including no pubDate)', async () => {
        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'some-guid', undefined, undefined, null, undefined);
        expect(mockRes.status).toHaveBeenCalledWith(400);
    });
});

describe('uploadAudio - error handling', () => {
    let mockReq;
    let mockRes;

    beforeEach(() => {
        mockReq = {};
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
        };
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('returns 500 when formidable encounters a parse error', async () => {
        const parseError = new Error('Unexpected end of multipart data');

        formidable.IncomingForm.mockImplementation(() => ({
            parse: jest.fn((req, callback) => callback(parseError, {}, {})),
        }));

        const { uploadAudio } = require('../src/controllers/fileController');
        await uploadAudio(mockReq, mockRes);

        expect(mockRes.status).toHaveBeenCalledWith(500);
        expect(mockRes.send).toHaveBeenCalledWith(
            expect.stringContaining('An error occurred while uploading the file.')
        );
    });
});

describe('uploadAudio - file size filtering', () => {
    let mockReq;
    let mockRes;

    beforeEach(() => {
        mockReq = {};
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
        };

        googleDriveService.authenticate.mockResolvedValue({});
        googleDriveService.uploadFile.mockResolvedValue('audio-file-id');
        googleDriveService.shareFile.mockResolvedValue('https://drive.google.com/uc?id=audio-file-id');
        githubService.fetchLatestChanges.mockResolvedValue();
        githubService.commitChanges.mockResolvedValue();
        getAudioDurationInSeconds.mockResolvedValue(3600);
        Feed.fromFile.mockReturnValue({ addEpisode: jest.fn().mockResolvedValue() });
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    test('returns 400 when submitted audio file is 0 bytes', async () => {
        formidable.IncomingForm.mockImplementation(() => ({
            parse: jest.fn((req, callback) => callback(null,
                { speaker: ['John'], title: ['Sermon'], description: ['Desc'] },
                { audio: [{ size: 0, filepath: '/tmp/audio.mp3' }] }
            )),
        }));

        const { uploadAudio } = require('../src/controllers/fileController');
        await uploadAudio(mockReq, mockRes);

        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(mockRes.send).toHaveBeenCalledWith('No file uploaded.');
    });

    test('ignores 0-byte PDF and uploads audio without PDF', async () => {
        // uploadAudio does not await the async parse callback, so we capture
        // its returned Promise and await it directly to let processRequest finish.
        let parseCallbackPromise;
        formidable.IncomingForm.mockImplementation(() => ({
            parse: jest.fn((req, callback) => {
                parseCallbackPromise = callback(null,
                    { speaker: ['John'], title: ['Sermon'], description: ['Desc'] },
                    {
                        audio: [{ size: 5000, filepath: '/tmp/audio.mp3' }],
                        pdf: [{ size: 0, filepath: '/tmp/empty.pdf' }],
                    }
                );
            }),
        }));

        const { uploadAudio } = require('../src/controllers/fileController');
        uploadAudio(mockReq, mockRes);
        await parseCallbackPromise;

        expect(googleDriveService.uploadPdf).not.toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });
});


describe('processDelete', () => {
    let mockRes, mockFeedInstance;

    beforeEach(() => {
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
        };
        mockFeedInstance = {deleteEpisode: jest.fn().mockResolvedValue()};
        Feed.fromFile.mockReturnValue(mockFeedInstance);
        githubService.fetchLatestChanges.mockResolvedValue();
        githubService.commitChanges.mockResolvedValue();
        githubService.pushChanges.mockResolvedValue();
    });

    afterEach(() => jest.clearAllMocks());

    test('deletes the entry, commits and pushes, and never touches Drive', async () => {
        const {processDelete} = require('../src/controllers/fileController');
        await processDelete(mockRes, 'abc-123');
        expect(mockFeedInstance.deleteEpisode).toHaveBeenCalledWith('abc-123');
        expect(githubService.commitChanges).toHaveBeenCalled();
        expect(githubService.pushChanges).toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(googleDriveService.uploadFile).not.toHaveBeenCalled();
    });

    test('explains when the episode is already gone', async () => {
        mockFeedInstance.deleteEpisode.mockRejectedValue(new Error('Episode with GUID x not found.'));
        const {processDelete} = require('../src/controllers/fileController');
        await processDelete(mockRes, 'x');
        expect(mockRes.status).toHaveBeenCalledWith(500);
        expect(mockRes.send).toHaveBeenCalledWith(expect.stringContaining('no longer in the podcast list'));
        expect(githubService.pushChanges).not.toHaveBeenCalled();
    });

    test('gives a plain-English message when GitHub push fails', async () => {
        githubService.pushChanges.mockRejectedValue(new Error('Error pushing changes: Authentication failed'));
        const {processDelete} = require('../src/controllers/fileController');
        await processDelete(mockRes, 'abc-123');
        expect(mockRes.send).toHaveBeenCalledWith(expect.stringContaining('GitHub'));
    });
});


describe('input checks (server side)', () => {
    let mockRes;
    beforeEach(() => {
        mockRes = {
            status: jest.fn().mockReturnThis(),
            send: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
        };
        googleDriveService.authenticate.mockResolvedValue({});
        githubService.fetchLatestChanges.mockResolvedValue();
        getAudioDurationInSeconds.mockResolvedValue(60);
    });
    afterEach(() => jest.clearAllMocks());

    const audio = { size: 1000, filepath: '/tmp/a.mp3', originalFilename: 'talk.mp3', mimetype: 'audio/mpeg' };
    const errorsOf = () => mockRes.json.mock.calls[0][0].errors;

    test('rejects an over-long title and speaker, and a bad character', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, audio, 'x'.repeat(61), 'Title with <b>', 'ok', null, false, undefined);
        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(errorsOf().speaker).toMatch(/60 characters or fewer/);
        expect(errorsOf().title).toMatch(/cannot contain/);
        expect(googleDriveService.uploadFile).not.toHaveBeenCalled();
    });

    test('rejects a description over 500 characters', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, audio, 'Ann', 'Hope', 'y'.repeat(501), null, false, undefined);
        expect(errorsOf().description).toMatch(/500 characters/);
    });

    test('rejects a date in the future', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, audio, 'Ann', 'Hope', '', null, false, '2999-01-01T10:00');
        expect(errorsOf().pubDate).toMatch(/after today/);
    });

    test.each(['talk.wav', 'talk.flac'])('rejects %s and says to export as MP3 or M4A', async name => {
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, { ...audio, originalFilename: name }, 'Ann', 'Hope', '', null, false, undefined);
        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(errorsOf().audio).toMatch(/export the recording as MP3 or M4A/);
        expect(googleDriveService.uploadFile).not.toHaveBeenCalled();
    });

    test('accepts m4a and labels it audio/x-m4a in the feed', async () => {
        const mockFeedInstance = { addEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);
        googleDriveService.uploadFile.mockResolvedValue('id');
        googleDriveService.shareFile.mockResolvedValue('https://drive.google.com/uc?id=id');
        githubService.commitChanges.mockResolvedValue();
        githubService.pushChanges.mockResolvedValue();
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, { ...audio, originalFilename: 'talk.M4A', mimetype: 'audio/x-m4a' }, 'Ann', 'Hope', '', null, false, undefined);
        expect(mockRes.status).toHaveBeenCalledWith(200);
        expect(googleDriveService.uploadFile.mock.calls[0][2]).toMatch(/\.m4a$/);
        expect(mockFeedInstance.addEpisode.mock.calls[0][0].enclosure.type).toBe('audio/x-m4a');
    });

    test('accepts any kind of resources file up to 1 GB, rejects bigger', async () => {
        const { processRequest } = require('../src/controllers/fileController');
        await processRequest(mockRes, audio, 'Ann', 'Hope', '', { size: 1025 * 1048576, filepath: '/tmp/r.zip', originalFilename: 'r.zip' }, false, undefined);
        expect(errorsOf().pdf).toMatch(/limit 1 GB/);
    });

    test('edit: rejects a bad description and a future date, without touching the feed', async () => {
        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'abc-123', 'Ann - Hope', 'z'.repeat(600), null, '2999-01-01T10:00');
        expect(mockRes.status).toHaveBeenCalledWith(400);
        expect(errorsOf().description).toBeDefined();
        expect(errorsOf().pubDate).toBeDefined();
        expect(githubService.pushChanges).not.toHaveBeenCalled();
    });

    test('edit: the PDF sentence added by the app does not count towards 500 characters', async () => {
        const mockFeedInstance = { updateEpisode: jest.fn().mockResolvedValue() };
        Feed.fromFile.mockReturnValue(mockFeedInstance);
        githubService.commitChanges.mockResolvedValue();
        githubService.pushChanges.mockResolvedValue();
        const sentence = 'Please view the <a href="https://drive.google.com/file/d/AAAAAAAAAAAA/view?usp=sharing">presentation slides on Google Drive</a> or view the <a href="https://drive.google.com/uc?id=AAAAAAAAAAAA">PDF directly here</a>.';
        const { processUpdate } = require('../src/controllers/fileController');
        await processUpdate(mockRes, 'abc-123', 'Ann - Hope', 'q'.repeat(500) + ' ' + sentence, null);
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });
});

describe('duplicate files in Drive', () => {
    let mockRes;
    beforeEach(() => {
        mockRes = {status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis(), write: jest.fn(), end: jest.fn()};
        googleDriveService.authenticate.mockResolvedValue({});
        googleDriveService.uploadFile.mockResolvedValue('new-audio-id');
        googleDriveService.shareFile.mockImplementation(async (a, id) => `https://drive.google.com/uc?id=${id}`);
        googleDriveService.uploadPdf.mockResolvedValue('new-pdf-id');
        googleDriveService.sharePdf.mockResolvedValue({viewerLink: 'v', directLink: 'd'});
        githubService.fetchLatestChanges.mockResolvedValue();
        githubService.commitChanges.mockResolvedValue();
        githubService.pushChanges.mockResolvedValue();
        getAudioDurationInSeconds.mockResolvedValue(60);
        Feed.fromFile.mockReturnValue({addEpisode: jest.fn().mockResolvedValue()});
    });
    afterEach(() => jest.clearAllMocks());

    test('checkDuplicates reports files already in the folder, using the upload names', async () => {
        const {checkDuplicates} = require('../src/controllers/fileController');
        googleDriveService.findFilesByName.mockImplementation(async (a, name) => (name === '2026-12-26 Ann Lee - Hope.mp3' ? [{id: 'abc', name}] : []));
        await checkDuplicates({body: {speaker: 'Ann Lee', title: 'Hope', pubDate: '2026-12-26T11:00', audioName: 'recording.mp3', resourceName: 'slides.pptx'}}, mockRes);
        expect(mockRes.json).toHaveBeenCalledWith({audio: {id: 'abc', name: '2026-12-26 Ann Lee - Hope.mp3'}, resource: null});
    });

    test('checkDuplicates answers "none" when anything fails', async () => {
        const {checkDuplicates} = require('../src/controllers/fileController');
        googleDriveService.authenticate.mockRejectedValue(new Error('No token'));
        await checkDuplicates({body: {speaker: 'Ann', title: 'Hope', audioName: 'a.mp3'}}, mockRes);
        expect(mockRes.json).toHaveBeenCalledWith({audio: null, resource: null});
    });

    test('Use existing: nothing is uploaded and the existing file is linked', async () => {
        const {processRequest} = require('../src/controllers/fileController');
        googleDriveService.findFilesByName.mockResolvedValue([{id: 'old-audio', name: 'x'}]);
        const audioFile = {size: 5000, filepath: '/tmp/a.mp3', originalFilename: 'a.mp3'};
        await processRequest(mockRes, audioFile, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {audioId: 'old-audio'});
        expect(googleDriveService.uploadFile).not.toHaveBeenCalled();
        expect(googleDriveService.shareFile).toHaveBeenCalledWith({}, 'old-audio');
        expect(mockRes.status).toHaveBeenCalledWith(200);
    });

    test('Use existing is refused if that file is not really in the folder with that name', async () => {
        const {processRequest} = require('../src/controllers/fileController');
        googleDriveService.findFilesByName.mockResolvedValue([]);
        const audioFile = {size: 5000, filepath: '/tmp/a.mp3', originalFilename: 'a.mp3'};
        await processRequest(mockRes, audioFile, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {audioId: 'someone-elses-file'});
        expect(googleDriveService.uploadFile).not.toHaveBeenCalled();
        expect(googleDriveService.shareFile).not.toHaveBeenCalled();
        expect(mockRes.status).toHaveBeenCalledWith(500);
    });

    test('Upload (no existing id) still uploads a new copy', async () => {
        const {processRequest} = require('../src/controllers/fileController');
        const audioFile = {size: 5000, filepath: '/tmp/a.mp3', originalFilename: 'a.mp3'};
        await processRequest(mockRes, audioFile, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {});
        expect(googleDriveService.uploadFile).toHaveBeenCalled();
    });

    describe('a recording already in Drive, with no file chosen', () => {
        const big = {id: 'big-1', name: '2026-12-26 Ann - Hope.m4a', size: 3 * 1024 * 1048576};
        beforeEach(() => {
            googleDriveService.authenticate.mockResolvedValue({getAccessToken: async () => ({token: 'tok'})});
            googleDriveService.getAudioInFolder.mockImplementation(async (a, id) => (id === 'big-1' ? big : null));
            googleDriveService.findFilesByName.mockResolvedValue([big]);
            driveDuration.getDriveAudioDuration.mockResolvedValue(3600.4);
        });

        test('is used: size and length come from Drive, nothing is uploaded', async () => {
            const {processRequest} = require('../src/controllers/fileController');
            const episodes = [];
            Feed.fromFile.mockReturnValue({addEpisode: jest.fn(async e => episodes.push(e))});
            await processRequest(mockRes, null, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {audioId: 'big-1'});
            expect(mockRes.status).toHaveBeenCalledWith(200);
            expect(googleDriveService.uploadFile).not.toHaveBeenCalled();
            expect(getAudioDurationInSeconds).not.toHaveBeenCalled();
            expect(driveDuration.getDriveAudioDuration).toHaveBeenCalledWith('tok', 'big-1');
            expect(googleDriveService.shareFile).toHaveBeenCalledWith(expect.anything(), 'big-1');
            expect(episodes[0].enclosure.length).toBe(big.size);
            expect(episodes[0].enclosure.type).toBe('audio/x-m4a');
        });

        test('is refused if the id is not a recording with this episode name', async () => {
            const {processRequest} = require('../src/controllers/fileController');
            await processRequest(mockRes, null, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {audioId: 'someone-elses-file'});
            expect(googleDriveService.shareFile).not.toHaveBeenCalled();
            expect(githubService.pushChanges).not.toHaveBeenCalled();
        });

        test('stops with a clear message if the length cannot be read', async () => {
            const {processRequest} = require('../src/controllers/fileController');
            driveDuration.getDriveAudioDuration.mockRejectedValue(new Error('boom'));
            await processRequest(mockRes, null, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {audioId: 'big-1'});
            expect(githubService.pushChanges).not.toHaveBeenCalled();
            expect(mockRes.status).toHaveBeenCalledWith(500);
        });

        test('with no file and no existing recording, the upload is still refused', async () => {
            const {processRequest} = require('../src/controllers/fileController');
            await processRequest(mockRes, null, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {});
            expect(mockRes.status).toHaveBeenCalledWith(400);
        });

        const lookup = async (body = {}) => {
            const {checkDuplicates} = require('../src/controllers/fileController');
            await checkDuplicates({body: {speaker: 'Ann', title: 'Hope', pubDate: '2026-12-26T11:00', audioName: '', lookForDriveAudio: true, driveFileName: 'Big sermon.m4a', ...body}}, mockRes);
            return mockRes.json.mock.calls[0][0];
        };

        test('the typed Drive file name is found (spaces around it ignored)', async () => {
            const answer = await lookup({driveFileName: ' Big sermon.m4a '});
            expect(googleDriveService.findFilesByName).toHaveBeenCalledWith(expect.anything(), 'Big sermon.m4a');
            expect(answer).toEqual({audio: big, resource: null, problem: null});
        });

        test('an empty name is refused before Drive is asked', async () => {
            expect((await lookup({driveFileName: '  '})).problem).toBe('empty');
            expect(googleDriveService.findFilesByName).not.toHaveBeenCalled();
        });

        test('a name without an audio extension is refused before Drive is asked', async () => {
            expect((await lookup({driveFileName: 'notes.docx'})).problem).toBe('extension');
            expect((await lookup({driveFileName: 'Big sermon'})).problem).toBe('extension');
            expect(googleDriveService.findFilesByName).not.toHaveBeenCalled();
        });

        test('no name match is "not-found"', async () => {
            googleDriveService.findFilesByName.mockResolvedValue([]);
            expect((await lookup()).problem).toBe('not-found');
        });

        test('more than one file with that name is "multiple"', async () => {
            googleDriveService.findFilesByName.mockResolvedValue([big, {...big, id: 'big-2'}]);
            expect((await lookup()).problem).toBe('multiple');
        });

        test('an empty (0 byte) file is refused', async () => {
            googleDriveService.findFilesByName.mockResolvedValue([{...big, size: 0}]);
            expect((await lookup()).problem).toBe('empty-file');
        });

        test('Google not signed in, or signed in with the old narrow access', async () => {
            googleDriveService.authenticate.mockRejectedValueOnce(new Error('No token found'));
            expect((await lookup()).problem).toBe('not-signed-in');
            mockRes.json.mockClear();
            config.googleTokenOk.mockReturnValueOnce(false);
            expect((await lookup()).problem).toBe('scope');
            expect(googleDriveService.findFilesByName).not.toHaveBeenCalled();
        });

        test('Drive refusing the sign-in, or being unreachable, are told apart', async () => {
            googleDriveService.findFilesByName.mockRejectedValueOnce(new Error('Error looking in Google Drive: invalid_grant'));
            expect((await lookup()).problem).toBe('not-signed-in');
            mockRes.json.mockClear();
            googleDriveService.findFilesByName.mockRejectedValueOnce(new Error('Error looking in Google Drive: getaddrinfo ENOTFOUND'));
            expect((await lookup()).problem).toBe('drive');
        });

        test('a resources file already in Drive is reported too', async () => {
            googleDriveService.findFilesByName.mockImplementation(async (a, name) => (name === 'Big sermon.m4a' ? [big] : [{id: 'r1', name, size: 5}]));
            const answer = await lookup({resourceName: 'slides.pptx'});
            expect(answer.resource).toEqual({id: 'r1', name: '2026-12-26 Ann - Hope.pptx', size: 5});
        });

        test('an empty recording in Drive stops the upload before anything is changed', async () => {
            const {processRequest} = require('../src/controllers/fileController');
            googleDriveService.getAudioInFolder.mockResolvedValue({...big, size: 0});
            await processRequest(mockRes, null, 'Ann', 'Hope', 'd', null, false, '2026-12-26T11:00', {audioId: 'big-1'});
            expect(googleDriveService.shareFile).not.toHaveBeenCalled();
            expect(githubService.pushChanges).not.toHaveBeenCalled();
        });
    });
});

describe('driveNames', () => {
    let mockRes;
    beforeEach(() => {
        mockRes = {status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis()};
        googleDriveService.authenticate.mockResolvedValue({});
    });
    afterEach(() => jest.clearAllMocks());

    test('answers with the names Drive has, ignoring bad ids', async () => {
        const {driveNames} = require('../src/controllers/fileController');
        googleDriveService.getFileNames.mockResolvedValue({'abcdefghij1': '2026-12-26 Ann - Hope.mp3'});
        await driveNames({body: {ids: ['abcdefghij1', 'bad id!', 42]}}, mockRes);
        expect(googleDriveService.getFileNames).toHaveBeenCalledWith({}, ['abcdefghij1']);
        expect(mockRes.json).toHaveBeenCalledWith({names: {'abcdefghij1': '2026-12-26 Ann - Hope.mp3'}});
    });

    test('answers with no names, not an error, when Drive cannot be reached', async () => {
        const {driveNames} = require('../src/controllers/fileController');
        googleDriveService.authenticate.mockRejectedValue(new Error('No token'));
        await driveNames({body: {ids: ['abcdefghij1']}}, mockRes);
        expect(mockRes.json).toHaveBeenCalledWith({names: {}});
    });
});
