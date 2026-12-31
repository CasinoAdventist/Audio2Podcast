const express = require('express');
const fileRoutes = require('./routes/fileRoutes');
const authRoutes = require('./routes/authRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const path = require('path');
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

// Routes
app.use('/api/files', fileRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/app-settings', settingsRoutes);

// Serve the upload page
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'upload.html'));
});

// Serve the edit entries page
app.get('/edit', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'edit.html'));
});

// Serve the settings page (Google and GitHub sign-in details, folders, time zone)
app.get('/settings', (req, res) => {
    res.sendFile(path.join(__dirname, 'views', 'settings.html'));
});

// Start the server
app.listen(PORT, HOST, () => {
    console.log(`Server is running. Open http://localhost:${PORT} in a web browser.`);
});
