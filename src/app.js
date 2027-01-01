const express = require('express');
const fileRoutes = require('./routes/fileRoutes');
const authRoutes = require('./routes/authRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const path = require('path');
const fs = require('fs');
const config = require('./config');
require('./services/staging').init();
const app = express();
const PORT = process.env.PORT || 3000;
// Only this computer can reach the app (it has no password), which also avoids firewall pop-ups.
const HOST = '127.0.0.1';

// Middleware
app.use((req, _res, next) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
    next();
});
app.use(express.json());
app.use(express.static(path.join(__dirname, '../public')));

// Pages are sent with the organisation name (from the Settings page) filled in, so it shows at once.
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
function sendPage(res, name) {
    fs.readFile(path.join(__dirname, 'views', name), 'utf8', (error, html) => {
        if (error) return res.status(500).send('This page could not be loaded.');
        res.type('html').send(html.replace(/\{\{ORGANISATION\}\}/g, escapeHtml(config.get().organisationName)));
    });
}

// Routes
app.use('/api/files', fileRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/app-settings', settingsRoutes);

// Serve the upload page
app.get('/', (req, res) => {
    sendPage(res, 'upload.html');
});

// Serve the edit entries page
app.get('/edit', (req, res) => {
    sendPage(res, 'edit.html');
});

// Serve the settings page (Google and GitHub sign-in details, folders, time zone)
app.get('/settings', (req, res) => {
    sendPage(res, 'settings.html');
});

// Start the server
app.listen(PORT, HOST, () => {
    console.log(`Server is running. Open http://localhost:${PORT} in a web browser.`);
    // First run: if the podcast folder is missing or empty and its address is known, download the feed now.
    const feedDownload = require('./services/feedDownload');
    try {
        if (feedDownload.needsDownload()) {
            console.log('Downloading the podcast feed for the first time...');
            feedDownload.downloadFromSettings().then(r => console.log(r.ok ? r.message : `Podcast feed not downloaded: ${r.message}`));
        }
    } catch (error) { console.error('Could not check the podcast folder:', error.message); }
});
