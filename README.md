# FILE: /node-audio-upload-app/node-audio-upload-app/README.md

# Node Audio Upload App

This project is a Node.js application that allows users to upload audio recordings to Google Drive and update an RSS feed XML file on GitHub. It includes user authentication and file handling features.

## Features

- User authentication using Google OAuth2
- Upload audio recordings to Google Drive
- Update RSS feed XML file on GitHub
- Simple web interface for file uploads

## Project Structure

```
node-audio-upload-app
├── src
│   ├── controllers
│   ├── routes
│   ├── services
│   ├── views
│   └── app.js
├── config
├── public
│   └── styles.css
├── package.json
├── .gitignore
└── README.md
```

## Installation

1. Clone the repository:
   ```
   git clone <repository-url>
   ```

2. Navigate to the project directory:
   ```
   cd node-audio-upload-app
   ```

   The podcast feed is downloaded for you into a `Podcast` folder inside it (when you save Settings, and when the app starts). To do it by hand: `git clone https://github.com/YOUR-GITHUB-USERNAME/YOUR-PODCAST-REPO Podcast`.

3. Install the dependencies:
   ```
   npm install
   ```

4. Start the app, open the **Settings** page (`http://localhost:3000/settings`) and fill in the podcast folder, Google client ID and secret, and your GitHub username and token. Everything is saved in one file, `config/settings.json`, which is never uploaded to GitHub. Secrets are shown only as asterisks; type a new value to replace one. (Older `app.json`, `google_app.json`, `token.json` and `git-credentials` files are moved into `settings.json` automatically.)

## Usage

Easiest: double-click the launcher in the `launchers` folder (see `launchers/README.md`). It updates and starts the app and opens the page for you.

Or from a terminal:

1. Start the application:
   ```
   npm start
   ```

2. Open your web browser and navigate to `http://localhost:3000/` to access the upload page.

3. Click the Authenticate link to log into Google.

4. Use the form to upload audio recordings and authenticate with Google.

## Contributing

Contributions are welcome! Please open an issue or submit a pull request for any improvements or bug fixes.

## License

This project is licensed under the MIT License.