// FILE: /node-audio-upload-app/node-audio-upload-app/src/controllers/fileController.js

const {uploadFile, shareFile, uploadPdf, sharePdf, authenticate} = require('../services/googleDriveService');
const {fetchLatestChanges, commitChanges, pushChanges} = require('../services/githubService');
const appConfig = require('../../config/app.json');
const formidable = require('formidable');
const leftPad = require('left-pad');
const {Feed} = require('../feed');
const {Episode} = require('../episode');
const {getAudioDurationInSeconds} = require('get-audio-duration');
const fs = require('fs').promises;
const {createReporter, friendlyError} = require('../progress');
const {checkLink} = require('../services/linkChecker');

exports.uploadAudio = async (req, res) => {
    try {
        const form = new formidable.IncomingForm({ allowEmptyFiles: true, minFileSize: 0 });
        form.parse(req, async (err, fields, files) => {
            if (err != null) {
                console.error(err);
                return res.status(500).send('An error occurred while uploading the file. ' + err);
            }

            const pdfFile = (files.pdf?.[0]?.size > 0) ? files.pdf[0] : null;
            const audioFile = (files.audio?.[0]?.size > 0) ? files.audio[0] : null;
            const stream = (req.headers?.accept || '').includes('application/x-ndjson');
            await processRequest(res, audioFile, fields.speaker?.[0], fields.title?.[0], fields.description?.[0], pdfFile, stream);
        });
    } catch (error) {
        console.error(error);
        res.status(500).send('An error occurred while uploading the file.');
    }
};

const processRequest = async (res, audioFile, speaker, sermonTitle, description, pdfFile = null, stream = false) => {
    if (!speaker || !sermonTitle) {
        return res.status(400).send('Speaker and title are required.');
    }
    if (!audioFile) {
        return res.status(400).send('No file uploaded.');
    }
    const report = createReporter(res, stream);
    const mb = bytes => (bytes / 1048576).toFixed(1);
    try {
        const now = new Date();
        const datePart = `${now.getFullYear()}-${leftPad(now.getMonth() + 1, 2, '0')}-${leftPad(now.getDate(), 2, '0')}`;
        const newFileName = `${datePart} ${speaker} - ${sermonTitle}.mp3`;

        report.progress(1);
        report.log('Recording received by the app. Checking the Google sign-in...');
        const auth = await authenticate();

        report.log('Getting the latest podcast list from GitHub, and reading the recording length...');
        const size = audioFile.size;
        const [, duration] = await Promise.all([
            fetchLatestChanges(appConfig.feedRepo, appConfig.feedBranch),
            getAudioDurationInSeconds(audioFile.filepath)
        ]);
        report.progress(5);

        // Upload the audio file to Google Drive (the slow step). Progress runs from 5% to 75%.
        report.log(`Uploading the recording to Google Drive (${mb(size)} MB). This is the slow part...`);
        let lastLogged = 0;
        const driveResponse = await uploadFile(auth, audioFile.filepath, newFileName, sent => {
            report.progress(5 + 70 * Math.min(1, sent / size));
            const pct = Math.floor(100 * sent / size / 10) * 10;
            if (pct > lastLogged && pct < 100) {
                lastLogged = pct;
                report.log(`  ...${pct}% of the recording uploaded`);
            }
        });
        report.progress(75);
        report.log('Recording uploaded. Making it available to podcast apps...');
        const shareLink = await shareFile(auth, driveResponse);
        report.progress(80);

        // Optionally upload a PDF and append links to description
        let finalDescription = description || '';
        if (pdfFile) {
            report.log(`Uploading the slides PDF (${mb(pdfFile.size)} MB)...`);
            const pdfFileName = `${datePart} ${speaker} - ${sermonTitle}.pdf`;
            const pdfFileId = await uploadPdf(auth, pdfFile.filepath, pdfFileName);
            const pdfLinks = await sharePdf(auth, pdfFileId);
            const pdfLinkText = `Please view the <a href="${pdfLinks.viewerLink}">presentation slides on Google Drive</a> or view the <a href="${pdfLinks.directLink}">PDF directly here</a>.`;
            finalDescription = finalDescription ? `${finalDescription} ${pdfLinkText}` : pdfLinkText;
            report.log('Slides uploaded.');
        }
        report.progress(88);

        report.log('Adding the new episode to the podcast list...');
        const episodeTitle = `${speaker} - ${sermonTitle}`;
        const episode = new Episode(episodeTitle, finalDescription, shareLink, size, duration);
        const filePath = combinePath(appConfig.feedRepo, 'rss_feed.xml');
        const feed = Feed.fromFile(filePath);
        await feed.addEpisode(episode);

        const textToRemove = ' xmlns="http://www.w3.org/1999/xhtml"';
        await removeTextFromFile(filePath, textToRemove);
        report.progress(92);

        report.log('Saving the change and sending it to GitHub...');
        await commitChanges(appConfig.feedRepo, episodeTitle);
        report.progress(95);
        await pushChanges(appConfig.feedRepo);
        report.progress(100);

        console.log(`${new Date().toISOString()} File uploaded and RSS feed updated successfully.`);
        report.log('All done. The episode is now in the podcast. (Podcast apps can take a little while to show it.)');
        report.done('File uploaded and RSS feed updated successfully.');
    } catch (error) {
        console.error(`${new Date().toISOString()} Upload failed:`, error);
        report.fail(friendlyError(error));
    }
};

exports.listEntries = async (req, res) => {
    try {
        await fetchLatestChanges(appConfig.feedRepo, appConfig.feedBranch);
        const filePath = combinePath(appConfig.feedRepo, 'rss_feed.xml');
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
        const form = new formidable.IncomingForm();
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
        return res.status(400).send('At least one field (title, description, pubDate, or PDF) must be provided.');
    }

    let finalDescription = description;

    if (pdfFile) {
        const auth = await authenticate();
        const now = new Date();
        const datePart = `${now.getFullYear()}-${leftPad(now.getMonth() + 1, 2, '0')}-${leftPad(now.getDate(), 2, '0')}`;
        const pdfFileName = title ? `${datePart} ${title}.pdf` : `${datePart} ${guid}.pdf`;
        const pdfFileId = await uploadPdf(auth, pdfFile.filepath, pdfFileName);
        const pdfLinks = await sharePdf(auth, pdfFileId);
        const pdfLinkText = `Please view the <a href="${pdfLinks.viewerLink}">presentation slides on Google Drive</a> or view the <a href="${pdfLinks.directLink}">PDF directly here</a>.`;
        finalDescription = finalDescription !== undefined && finalDescription !== ''
            ? `${finalDescription} ${pdfLinkText}`
            : pdfLinkText;
    }

    const filePath = combinePath(appConfig.feedRepo, 'rss_feed.xml');
    const feed = Feed.fromFile(filePath);

    try {
        await fetchLatestChanges(appConfig.feedRepo, appConfig.feedBranch);
        await feed.updateEpisode(guid, {title, description: finalDescription, pubDate});

        const textToRemove = ' xmlns="http://www.w3.org/1999/xhtml"';
        await removeTextFromFile(filePath, textToRemove);

        await commitChanges(appConfig.feedRepo, `Update entry: ${title || guid}`);
        await pushChanges(appConfig.feedRepo);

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
        const filePath = combinePath(appConfig.feedRepo, 'rss_feed.xml');
        const feed = Feed.fromFile(filePath);

        report.progress(5);
        report.log('Getting the latest podcast list from GitHub...');
        await fetchLatestChanges(appConfig.feedRepo, appConfig.feedBranch);
        report.progress(30);

        report.log('Removing the episode from the podcast list...');
        await feed.deleteEpisode(guid);
        const textToRemove = ' xmlns="http://www.w3.org/1999/xhtml"';
        await removeTextFromFile(filePath, textToRemove);
        report.progress(55);

        report.log('Saving the change and sending it to GitHub...');
        await commitChanges(appConfig.feedRepo, `Delete entry: ${guid}`);
        report.progress(80);
        await pushChanges(appConfig.feedRepo);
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

// Checks that attachment links (audio and slides) for an episode work. Body: {links: [{url, kind}]}
exports.checkLinks = async (req, res) => {
    try {
        const links = Array.isArray(req.body?.links) ? req.body.links.slice(0, 10) : [];
        const results = await Promise.all(links.map(async ({url, kind}) => {
            try {
                return {url, ...(await checkLink(String(url), kind === 'pdf' ? 'pdf' : 'audio'))};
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
