// FILE: /node-audio-upload-app/node-audio-upload-app/src/controllers/fileController.js

const {uploadFile, shareFile, uploadPdf, sharePdf, authenticate, findFilesByName, getAudioInFolder, getFileNames} = require('../services/googleDriveService');
const {getDriveAudioDuration} = require('../services/driveDuration');
const {fetchLatestChanges, commitChanges, pushChanges} = require('../services/githubService');
const config = require('../config');
const formidable = require('formidable');
const {Feed} = require('../feed');
const {Episode} = require('../episode');
const {getAudioDurationInSeconds} = require('get-audio-duration');
const fs = require('fs').promises;
const {createReporter, friendlyError} = require('../progress');
const {checkLink} = require('../services/linkChecker');
const nodePath = require('path');
const staging = require('../services/staging');
const Validation = require('../../public/validation');
const {configuredOffsetMinutes, offsetLabel, toRfc822, toLocalInput, lastSaturdayAt11, previousSaturdayAt11, todayName, todayAt11, endOfToday} = require('../dateUtil');

const MB = 1048576;
const rejectInput = (res, errors) => res.status(400).json({errors});

// The feed's content type for an audio file, from its extension (files without a name are treated as MP3).
const audioExtension = file => (file?.originalFilename ? nodePath.extname(file.originalFilename).toLowerCase() : '.mp3');
const audioMime = file => Validation.AUDIO_TYPES[audioExtension(file)] || 'audio/mpeg';

// A resource can be any file. Keep a plain file extension and a sane content type for Google Drive.
const resourceExtension = file => {
    const ext = nodePath.extname(file?.originalFilename || '').toLowerCase();
    return /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : '';
};
const resourceMime = file => (/^[\w.+-]+\/[\w.+-]+$/.test(file?.mimetype || '') ? file.mimetype : 'application/octet-stream');
const resourceSentence = links => `Please view the <a href="${links.viewerLink}">presentation resources on Google Drive</a> or download the <a href="${links.directLink}">file directly here</a>.`;

// Limits and the feed time zone, so the web pages use exactly the same rules as the server.
exports.settings = (req, res) => {
    const offset = configuredOffsetMinutes();
    res.json({
        limits: Validation.LIMITS,
        utcOffset: offsetLabel(offset),
        maxLocal: endOfToday(new Date(), offset),
        defaultLocal: lastSaturdayAt11(new Date(), offset),
        today: todayAt11(new Date(), offset),
        previousSaturday: previousSaturdayAt11(new Date(), offset),
        todayName: todayName(new Date(), offset)
    });
};

// Receives a file as soon as it is chosen on the page (the raw file is the request body).
// Headers: X-File-Kind (audio or pdf), X-File-Name (URL-encoded), X-File-Type.
exports.stageFile = (req, res) => {
    const kind = req.headers['x-file-kind'] === 'pdf' ? 'pdf' : 'audio';
    let name = '';
    try { name = decodeURIComponent(String(req.headers['x-file-name'] || '')); } catch (e) { name = ''; }
    const mimetype = String(req.headers['x-file-type'] || '');
    const limitMB = kind === 'audio' ? Validation.LIMITS.audioMB : Validation.LIMITS.resourceMB;
    const problem = kind === 'audio' ? Validation.validateAudioFile(name, 0, mimetype) : null;
    if (problem || !name) {
        req.resume();
        return res.status(400).json({error: problem || 'No file name was given.'});
    }
    staging.receive(req, {kind, originalFilename: name, mimetype, maxBytes: limitMB * MB}, (error, info) => {
        if (error) {
            if (res.headersSent) return;
            if (error.code === 'TOO_BIG') return res.status(413).json({error: kind === 'audio' ? Validation.validateAudioFile(name, limitMB * MB + 1) : Validation.validateResourceFile(name, limitMB * MB + 1)});
            return res.status(500).json({error: 'The file could not be loaded by the app.'});
        }
        res.json(info);
    });
};

// Throws away loaded files that will not be used: one id in the address, or {ids: [...]} in the body
// (the page sends the second form as it closes).
exports.discardStaged = (req, res) => {
    const ids = req.params.id ? [req.params.id] : (Array.isArray(req.body?.ids) ? req.body.ids : []);
    ids.filter(staging.isId).forEach(id => staging.discard(id));
    res.json({ok: true});
};

exports.uploadAudio = async (req, res) => {
    try {
        const maxBytes = (Validation.LIMITS.audioMB + Validation.LIMITS.resourceMB) * MB;
        const form = new formidable.IncomingForm({ allowEmptyFiles: true, minFileSize: 0, maxFileSize: maxBytes, maxTotalFileSize: maxBytes });
        form.parse(req, async (err, fields, files) => {
            if (err != null) {
                console.error(err);
                if (err.code === 1009 || err.code === 1016) {
                    return res.status(413).send('The files are too big. The limits are ' + Validation.sizeLabel(Validation.LIMITS.audioMB) + ' for the audio and ' + Validation.sizeLabel(Validation.LIMITS.resourceMB) + ' for the resources file.');
                }
                return res.status(500).send('An error occurred while uploading the file. ' + err);
            }

            let pdfFile = (files.pdf?.[0]?.size > 0) ? files.pdf[0] : null;
            let audioFile = (files.audio?.[0]?.size > 0) ? files.audio[0] : null;
            // Files the browser already sent when they were chosen are picked up from the staging folder.
            const stagedAudioId = fields.stagedAudio?.[0], stagedPdfId = fields.stagedPdf?.[0];
            if (stagedAudioId) {
                audioFile = staging.take(stagedAudioId, 'audio');
                if (!audioFile) return res.status(400).send('The recording that was loaded is no longer available. Please choose the file again.');
            }
            if (stagedPdfId) {
                pdfFile = staging.take(stagedPdfId, 'pdf');
                if (!pdfFile) {
                    if (audioFile?.stagedId) staging.release(audioFile.stagedId);
                    return res.status(400).send('The resources file that was loaded is no longer available. Please choose the file again.');
                }
            }
            const stream = (req.headers?.accept || '').includes('application/x-ndjson');
            const existing = {audioId: fields.useExistingAudio?.[0] || null, resourceId: fields.useExistingResource?.[0] || null};
            await processRequest(res, audioFile, fields.speaker?.[0], fields.title?.[0], fields.description?.[0], pdfFile, stream, fields.pubDate?.[0], existing);
            // A loaded file is deleted once its episode is published. After a problem it is kept, so trying again is quick.
            [audioFile, pdfFile].forEach(f => {
                if (!f?.stagedId) return;
                if (res.publishedOk) staging.discard(f.stagedId); else staging.release(f.stagedId);
            });
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('An error occurred while uploading the file.');
    }
};

const processRequest = async (res, audioFile, speaker, sermonTitle, description, pdfFile = null, stream = false, dateLocal = undefined, existing = {}) => {
    // Speaker name, sermon title and the audio file are compulsory. Everything else is optional.
    if (!String(speaker ?? '').trim() || !String(sermonTitle ?? '').trim()) {
        return res.status(400).send('Speaker and title are required.');
    }
    // The recording can instead be one already in Drive (for example a large file uploaded by hand),
    // chosen with "Use existing". Then no file is sent with the form.
    const driveAudioId = !audioFile && existing && existing.audioId ? existing.audioId : null;
    if (!audioFile && !driveAudioId) {
        return res.status(400).send('No file uploaded.');
    }

    // Check every input before doing any work, so nothing is uploaded when something is wrong.
    const errors = {};
    const speakerCheck = Validation.validateSpeaker(speaker);
    if (!speakerCheck.ok) errors.speaker = speakerCheck.error;
    const titleCheck = Validation.validateTitle(sermonTitle);
    if (!titleCheck.ok) errors.title = titleCheck.error;
    const descriptionCheck = Validation.validateDescription(description);
    if (!descriptionCheck.ok) errors.description = descriptionCheck.error;
    let pubDate = new Date();
    if (dateLocal !== undefined && dateLocal !== '') {
        const dateCheck = Validation.validateDate(dateLocal, configuredOffsetMinutes());
        if (!dateCheck.ok) errors.pubDate = dateCheck.error;
        else pubDate = dateCheck.value;
    }
    const audioError = audioFile ? Validation.validateAudioFile(audioFile.originalFilename, audioFile.size, audioFile.mimetype) : null;
    if (audioError) errors.audio = audioError;
    if (pdfFile) {
        const pdfError = Validation.validateResourceFile(pdfFile.originalFilename, pdfFile.size);
        if (pdfError) errors.pdf = pdfError;
    }
    if (Object.keys(errors).length > 0) {
        return rejectInput(res, errors);
    }
    speaker = speakerCheck.value;
    sermonTitle = titleCheck.value;
    description = descriptionCheck.value;

    const report = createReporter(res, stream);
    const mb = bytes => (bytes / 1048576).toFixed(1);
    let uploaded = false; // becomes true once the recording is in Google Drive
    try {
        const datePart = toLocalInput(pubDate).slice(0, 10);
        const baseName = `${datePart} ${speaker} - ${sermonTitle}`;
        let mime = audioFile ? audioMime(audioFile) : null;
        let newFileName = audioFile ? `${baseName}${audioExtension(audioFile)}` : null;

        report.progress(1);
        report.log(audioFile ? 'Recording received by the app. Checking the Google sign-in...' : 'Checking the Google sign-in...');
        const auth = await authenticate();

        let size;
        let duration;
        if (audioFile) {
            report.log('Getting the latest podcast list from GitHub, and reading the recording length...');
            size = audioFile.size;
            [, duration] = await Promise.all([
                fetchLatestChanges(config.get().feedRepo, config.get().feedBranch),
                getAudioDurationInSeconds(audioFile.filepath)
            ]);
        } else {
            // The recording is already in Drive: find it, then read its size and length from there.
            report.log('Getting the latest podcast list from GitHub, and reading the recording in Google Drive...');
            const [, driveFile] = await Promise.all([
                fetchLatestChanges(config.get().feedRepo, config.get().feedBranch),
                getAudioInFolder(auth, driveAudioId)
            ]);
            if (!driveFile) {
                throw new Error('The existing file could not be found in the Google Drive folder any more. Please try the upload again.');
            }
            if (!driveFile.size) {
                throw new Error('The recording in Google Drive is empty (0 bytes), so it cannot be used.');
            }
            newFileName = driveFile.name;
            mime = Validation.AUDIO_TYPES[nodePath.extname(driveFile.name).toLowerCase()] || 'audio/mpeg';
            size = driveFile.size;
            try {
                const token = (await auth.getAccessToken()).token;
                duration = await getDriveAudioDuration(token, driveAudioId);
            } catch (error) {
                console.error('Could not read the length of the file in Drive:', error.message);
                throw new Error('The length of the recording in Google Drive could not be read. Check the file plays normally, or choose the file on this computer instead.');
            }
        }
        report.progress(5);

        // The person may have chosen "Use existing" for a file that is already in Drive. Check that
        // the file really is in the podcast folder with this name before using it.
        const confirmExisting = async (id, name) => {
            if (!id) return null;
            const found = await findFilesByName(auth, name);
            if (!found.some(f => f.id === id)) {
                throw new Error('The existing file could not be found in Google Drive any more. Please try the upload again.');
            }
            return id;
        };
        const existingAudioId = await confirmExisting(existing.audioId, newFileName);

        // Upload the audio file to Google Drive (the slow step). Progress runs from 5% to 75%.
        let driveResponse;
        if (existingAudioId) {
            report.log('Using the recording that is already in Google Drive, so nothing is uploaded.');
            driveResponse = existingAudioId;
        } else {
            report.log(`Uploading the recording to Google Drive (${mb(size)} MB). This is the slow part...`);
            let lastLogged = 0;
            driveResponse = await uploadFile(auth, audioFile.filepath, newFileName, sent => {
                report.progress(5 + 70 * Math.min(1, sent / size));
                const pct = Math.floor(100 * sent / size / 10) * 10;
                if (pct > lastLogged && pct < 100) {
                    lastLogged = pct;
                    report.log(`  ...${pct}% of the recording uploaded`);
                }
            }, mime);
            uploaded = true;
            report.log('Recording uploaded.');
        }
        report.progress(75);
        report.log('Making it available to podcast apps...');
        const shareLink = await shareFile(auth, driveResponse);
        report.progress(80);

        // Optionally upload a resources file and append links to the description
        let finalDescription = description || '';
        if (pdfFile) {
            const pdfFileName = `${datePart} ${speaker} - ${sermonTitle}${resourceExtension(pdfFile)}`;
            const existingResourceId = await confirmExisting(existing.resourceId, pdfFileName);
            let pdfFileId;
            if (existingResourceId) {
                report.log('Using the resources file that is already in Google Drive, so nothing is uploaded.');
                pdfFileId = existingResourceId;
            } else {
                report.log(`Uploading the presentation resources file (${mb(pdfFile.size)} MB)...`);
                pdfFileId = await uploadPdf(auth, pdfFile.filepath, pdfFileName, undefined, resourceMime(pdfFile));
            }
            const pdfLinks = await sharePdf(auth, pdfFileId);
            const pdfLinkText = resourceSentence(pdfLinks);
            finalDescription = finalDescription ? `${finalDescription} ${pdfLinkText}` : pdfLinkText;
            report.log('Resources ready.');
        }
        report.progress(88);

        report.log('Adding the new episode to the podcast list...');
        const episodeTitle = `${speaker} - ${sermonTitle}`;
        const episode = new Episode(episodeTitle, finalDescription, shareLink, size, duration, pubDate, mime);
        const filePath = combinePath(config.get().feedRepo, 'rss_feed.xml');
        const feed = Feed.fromFile(filePath);
        await feed.addEpisode(episode);

        const textToRemove = ' xmlns="http://www.w3.org/1999/xhtml"';
        await removeTextFromFile(filePath, textToRemove);
        report.progress(92);

        report.log('Saving the change and sending it to GitHub...');
        await commitChanges(config.get().feedRepo, episodeTitle);
        report.progress(95);
        await pushChanges(config.get().feedRepo);
        report.progress(100);

        console.log(`${new Date().toISOString()} File uploaded and RSS feed updated successfully.`);
        report.log('All done. Episode has been added, but may take a little while to show on podcast apps.');
        report.log('=== SUCCESS ===');
        res.publishedOk = true;
        report.done('File uploaded and RSS feed updated successfully.');
    } catch (error) {
        console.error(`${new Date().toISOString()} Upload failed:`, error);
        report.fail(friendlyError(error, {uploaded}));
    }
};

exports.listEntries = async (req, res) => {
    try {
        await fetchLatestChanges(config.get().feedRepo, config.get().feedBranch);
        const filePath = combinePath(config.get().feedRepo, 'rss_feed.xml');
        const feed = Feed.fromFile(filePath);
        const episodes = await feed.getEpisodes();
        res.status(200).json(episodes);
    } catch (error) {
        console.error(error);
        res.status(500).send('An error occurred while reading the feed.');
    }
};

exports.updateEntry = async (req, res) => {
    try {
        const {guid} = req.params;
        const form = new formidable.IncomingForm({maxFileSize: Validation.LIMITS.resourceMB * MB});
        form.parse(req, async (err, fields, files) => {
            if (err != null) {
                console.error(err);
                return res.status(500).send('Error parsing form: ' + err);
            }
            const title = fields.title ? fields.title[0] : undefined;
            const description = fields.description !== undefined ? fields.description[0] : undefined;
            const pubDate = fields.pubDate ? fields.pubDate[0] : undefined;
            const pdfFile = (files.pdf?.[0]?.size > 0) ? files.pdf[0] : null;
            await processUpdate(res, guid, title, description, pdfFile, pubDate);
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('An error occurred while updating the entry.');
    }
};

const processUpdate = async (res, guid, title, description, pdfFile = null, pubDate = undefined) => {
    if (!title && description === undefined && !pdfFile && pubDate === undefined) {
        return res.status(400).send('At least one field (title, description, pubDate, or resources file) must be provided.');
    }

    // Check every input before doing any work.
    const errors = {};
    if (title) {
        const sep = title.indexOf(' - ');
        const speakerPart = sep === -1 ? '' : title.slice(0, sep);
        const titlePart = sep === -1 ? title : title.slice(sep + 3);
        const speakerCheck = Validation.validateSpeaker(speakerPart, {required: false});
        if (!speakerCheck.ok) errors.speaker = speakerCheck.error;
        const titleCheck = Validation.validateTitle(titlePart);
        if (!titleCheck.ok) errors.title = titleCheck.error;
        if (speakerCheck.ok && titleCheck.ok) {
            title = speakerCheck.value ? `${speakerCheck.value} - ${titleCheck.value}` : titleCheck.value;
        }
    }
    if (description !== undefined) {
        const descriptionCheck = Validation.validateDescription(description);
        if (!descriptionCheck.ok) errors.description = descriptionCheck.error;
        else description = descriptionCheck.value;
    }
    if (pubDate !== undefined) {
        const dateCheck = Validation.validateDate(pubDate, configuredOffsetMinutes());
        if (!dateCheck.ok) errors.pubDate = dateCheck.error;
        else pubDate = toRfc822(dateCheck.value);
    }
    if (pdfFile) {
        const pdfError = Validation.validateResourceFile(pdfFile.originalFilename, pdfFile.size);
        if (pdfError) errors.pdf = pdfError;
    }
    if (Object.keys(errors).length > 0) {
        return rejectInput(res, errors);
    }

    let finalDescription = description;

    if (pdfFile) {
        const auth = await authenticate();
        const datePart = toLocalInput(new Date()).slice(0, 10);
        const pdfFileName = (title ? `${datePart} ${title}` : `${datePart} ${guid}`) + resourceExtension(pdfFile);
        const pdfFileId = await uploadPdf(auth, pdfFile.filepath, pdfFileName, undefined, resourceMime(pdfFile));
        const pdfLinks = await sharePdf(auth, pdfFileId);
        const pdfLinkText = resourceSentence(pdfLinks);
        finalDescription = finalDescription !== undefined && finalDescription !== ''
            ? `${finalDescription} ${pdfLinkText}`
            : pdfLinkText;
    }

    const filePath = combinePath(config.get().feedRepo, 'rss_feed.xml');
    const feed = Feed.fromFile(filePath);

    try {
        await fetchLatestChanges(config.get().feedRepo, config.get().feedBranch);
        await feed.updateEpisode(guid, {title, description: finalDescription, pubDate});

        const textToRemove = ' xmlns="http://www.w3.org/1999/xhtml"';
        await removeTextFromFile(filePath, textToRemove);

        await commitChanges(config.get().feedRepo, `Update entry: ${title || guid}`);
        await pushChanges(config.get().feedRepo);

        res.status(200).send('Entry updated successfully.');
    } catch (error) {
        console.error(error);
        if (error.message && error.message.includes('not found')) {
            return res.status(404).send(error.message);
        }
        res.status(500).send('An error occurred while updating the entry.');
    }
};

// Removes an episode from the feed and pushes the change. Streams progress like the upload does.
exports.deleteEntry = async (req, res) => {
    const stream = (req.headers?.accept || '').includes('application/x-ndjson');
    await processDelete(res, req.params.guid, stream);
};

const processDelete = async (res, guid, stream = false) => {
    if (!guid) {
        return res.status(400).send('No episode was chosen.');
    }
    const report = createReporter(res, stream);
    try {
        const filePath = combinePath(config.get().feedRepo, 'rss_feed.xml');
        const feed = Feed.fromFile(filePath);

        report.progress(5);
        report.log('Getting the latest podcast list from GitHub...');
        await fetchLatestChanges(config.get().feedRepo, config.get().feedBranch);
        report.progress(30);

        report.log('Removing the episode from the podcast list...');
        await feed.deleteEpisode(guid);
        const textToRemove = ' xmlns="http://www.w3.org/1999/xhtml"';
        await removeTextFromFile(filePath, textToRemove);
        report.progress(55);

        report.log('Saving the change and sending it to GitHub...');
        await commitChanges(config.get().feedRepo, `Delete entry: ${guid}`);
        report.progress(80);
        await pushChanges(config.get().feedRepo);
        report.progress(100);

        console.log(`${new Date().toISOString()} Entry ${guid} deleted from the RSS feed.`);
        report.log('Done. The episode is removed from the podcast list. (Podcast apps can take a while to notice.)');
        report.done('Entry deleted.');
    } catch (error) {
        console.error(`${new Date().toISOString()} Delete failed:`, error);
        if (error.message && error.message.includes('not found')) {
            return report.fail('That episode is no longer in the podcast list. Reload this page to see the current list.');
        }
        report.fail(friendlyError(error));
    }
};

// Before an upload: are files with the same names already in the Drive folder? Body:
// {speaker, title, pubDate, audioName, resourceName}. Answers {audio, resource} with {id, name} or null.
// This only looks. If anything is unclear it answers "none found", and the upload carries on as normal.
exports.checkDuplicates = async (req, res) => {
    const none = {audio: null, resource: null};
    try {
        const b = req.body || {};
        if (b.lookForDriveAudio) return await lookForTypedDriveAudio(b, res);
        const speaker = Validation.validateSpeaker(b.speaker);
        const title = Validation.validateTitle(b.title);
        let when = new Date();
        if (b.pubDate) {
            const d = Validation.validateDate(b.pubDate, configuredOffsetMinutes());
            if (!d.ok) return res.json(none);
            when = d.value;
        }
        if (!speaker.ok || !title.ok || !b.audioName) return res.json(none);
        const datePart = toLocalInput(when).slice(0, 10);
        const base = `${datePart} ${speaker.value} - ${title.value}`;
        const auth = await authenticate();
        const audioName = base + audioExtension({originalFilename: String(b.audioName)});
        const [audio] = await findFilesByName(auth, audioName);
        let resource = null;
        if (b.resourceName) {
            [resource] = await findFilesByName(auth, base + resourceExtension({originalFilename: String(b.resourceName)}));
        }
        res.json({audio: audio || null, resource: resource || null});
    } catch (error) {
        console.error(error);
        res.json(none);
    }
};

// "Already manually uploaded": the person typed the name of an audio file that is in the Drive folder.
// Answers {audio, resource, problem}. problem is null, or one of: empty, extension, not-signed-in, scope,
// drive, not-found, multiple, empty-file. This only looks; nothing is changed.
async function lookForTypedDriveAudio(b, res) {
    const answer = (problem, audio = null, resource = null) => res.json({audio, resource, problem});
    const typed = String(b.driveFileName || '').trim();
    if (!typed) return answer('empty');
    if (!/\.(mp3|m4a|mp4)$/i.test(typed)) return answer('extension');

    let auth;
    try {
        auth = await authenticate();
    } catch (error) {
        return answer('not-signed-in');
    }
    if (!config.googleTokenOk(config.get().google.token)) return answer('scope');

    let files;
    try {
        files = await findFilesByName(auth, typed);
    } catch (error) {
        console.error(error.message);
        return answer(/invalid_grant|unauthor|401|403|insufficient|permission/i.test(error.message) ? 'not-signed-in' : 'drive');
    }
    if (files.length === 0) return answer('not-found');
    if (files.length > 1) return answer('multiple');
    if (!files[0].size) return answer('empty-file');

    // A resources file chosen on the form can also already be in Drive.
    let resource = null;
    try {
        const speaker = Validation.validateSpeaker(b.speaker);
        const title = Validation.validateTitle(b.title);
        let when = new Date();
        if (b.pubDate) {
            const d = Validation.validateDate(b.pubDate, configuredOffsetMinutes());
            if (d.ok) when = d.value;
        }
        if (b.resourceName && speaker.ok && title.ok) {
            const base = `${toLocalInput(when).slice(0, 10)} ${speaker.value} - ${title.value}`;
            [resource] = await findFilesByName(auth, base + resourceExtension({originalFilename: String(b.resourceName)}));
        }
    } catch (error) { /* carry on: the resources file is simply uploaded */ }
    return answer(null, files[0], resource || null);
}

// The names that Google Drive shows for files. Body: {ids: [...]}. Answers {names: {id: name}}.
// Only the names that could be read are included, so a failure just means fewer (or no) names.
exports.driveNames = async (req, res) => {
    try {
        const ids = (Array.isArray(req.body?.ids) ? req.body.ids : [])
            .filter(id => typeof id === 'string' && /^[A-Za-z0-9_-]{10,}$/.test(id))
            .slice(0, 10);
        if (!ids.length) return res.json({names: {}});
        const auth = await authenticate();
        res.json({names: await getFileNames(auth, ids)});
    } catch (error) {
        console.error(error.message);
        res.json({names: {}});
    }
};

// Checks that attachment links (audio and resources) for an episode work. Body: {links: [{url, kind}]}
exports.checkLinks = async (req, res) => {
    try {
        const links = Array.isArray(req.body?.links) ? req.body.links.slice(0, 10) : [];
        const results = await Promise.all(links.map(async ({url, kind}) => {
            try {
                return {url, ...(await checkLink(String(url), kind === 'audio' ? 'audio' : 'resource'))};
            } catch (error) {
                console.error(error);
                return {url, ok: false, message: 'This link could not be checked.'};
            }
        }));
        res.json({results});
    } catch (error) {
        console.error(error);
        res.status(500).json({results: []});
    }
};

const combinePath = (path1, path2) => {
    return path1.replace(/\/$/, '') + '/' + path2.replace(/^\//, '');
};

async function removeTextFromFile(filePath, textToRemove) {
    try {
        let data = await fs.readFile(filePath, 'utf8');
        const updatedData = data.replace(new RegExp(textToRemove, 'g'), '');
        await fs.writeFile(filePath, updatedData, 'utf8');
    } catch (err) {
        console.error(`Error reading file: ${err}`);
    }
}

module.exports.processRequest = processRequest;
module.exports.processUpdate = processUpdate;
module.exports.processDelete = processDelete;
module.exports.combinePath = combinePath;
