// One-off tidy-up: gives every episode in the podcast feed a season (its year), puts the episodes
// newest-first, then saves and sends the change to GitHub. Run it with:  npm run fix-feed
const config = require('../src/config');
const {Feed} = require('../src/feed');
const {fetchLatestChanges, commitChanges, pushChanges} = require('../src/services/githubService');
const {friendlyError} = require('../src/progress');
const path = require('path');

(async () => {
    try {
        console.log('Getting the latest podcast list from GitHub...');
        await fetchLatestChanges(config.get().feedRepo, config.get().feedBranch);
        const file = path.join(config.get().feedRepo, 'rss_feed.xml');
        console.log('Adding seasons and sorting newest first...');
        await Feed.fromFile(file).normalize();
        const fs = require('fs');
        fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/ xmlns="http:\/\/www\.w3\.org\/1999\/xhtml"/g, ''));
        console.log('Saving the change and sending it to GitHub...');
        await commitChanges(config.get().feedRepo, 'Add seasons and sort episodes newest first');
        await pushChanges(config.get().feedRepo);
        console.log('Done.');
    } catch (error) {
        console.error('Stopped:', friendlyError(error));
        console.error('Details:', error.message);
        process.exitCode = 1;
    }
})();
