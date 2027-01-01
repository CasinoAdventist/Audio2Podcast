# Podcast Manager: Install Guide

This guide shows a church volunteer, step by step, how to set up the **Podcast Manager** on one computer (a Mac or a Windows PC). You do not need to be technical. Take it slowly and tick off each step.

**What the app does:** you pick a sermon recording (and, if you like, some slides), and the app puts the recording on Google Drive and adds a new episode to your church's podcast feed. People then listen through Apple Podcasts, Spotify and other apps.

**How long it takes:** about 60 to 90 minutes the first time. You only do this once per computer.

**Words you will see**

| Word | What it means |
|---|---|
| Terminal / Command Prompt | A window where you type a command and press Enter. |
| Repository ("repo") | A folder of files stored on GitHub. |
| Token | A long secret code that works like a password for one job. |
| Secret | A password-like code. Never share it, email it, or upload it. |

Anything written like `YOUR-CHURCH-NAME` is a **placeholder**. Replace it with your own details, including the capital letters, but leave out the angle brackets or quotes unless shown.

---

## Before you start: what you need

- A Mac or a Windows PC with an internet connection.
- A **Google account** for your church (for example `yourchurch@gmail.com`). Recordings are stored in its Google Drive.
- A **GitHub account** for your church. Create one free at https://github.com/signup if you do not have one.
- About 100 MB of free disk space (more if you keep recordings on this computer).
- A square **logo** for the podcast (a JPG or PNG, between 1400 and 3000 pixels wide and tall).

Write these down as you go. You will need them in Step 7:

| Item | Your value |
|---|---|
| GitHub username | `YOUR-GITHUB-USERNAME` |
| Podcast repo name | `YOUR-PODCAST-REPO` |
| Google Drive folder ID | `YOUR-DRIVE-FOLDER-ID` |
| Church time zone offset | `YOUR-UTC-OFFSET` (for example `+10:00`) |

---

## Step 1. Install Node.js

Node.js is the engine that runs the app.

1. Go to https://nodejs.org
2. Click the green button marked **LTS** (this means "long-term support"). Download it. **Do not choose "Current".** The newest version can be too new for the app.
3. Open the downloaded file and click **Continue** or **Next** through the installer, accepting the defaults.
4. **Mac:** open **Terminal** (press Command+Space, type `Terminal`, press Enter). **Windows:** press the Windows key, type `Command Prompt`, press Enter.
5. Type `node -v` and press Enter. You should see a number such as `v22.11.0`. If you see "command not found" or "not recognized", close the window, open it again and retry. If it still fails, restart the computer.

## Step 2. Install Git

Git is the tool that downloads the app and sends your podcast updates to GitHub.

**Mac**
1. In Terminal type `git --version` and press Enter.
2. If it shows a version number, you already have it. Skip to Step 3.
3. If a box appears asking to install the "command line developer tools", click **Install** and wait. It takes a few minutes.

**Windows**
1. Go to https://git-scm.com/download/win. The download starts by itself.
2. Open the file and click **Next** through every screen, accepting the defaults. Click **Install**, then **Finish**.
3. Close and reopen Command Prompt, then type `git --version`. You should see a version number.

## Step 3. Create the podcast "feed" on GitHub

The feed is a small file that podcast apps read. You store it on GitHub.

1. Sign in at https://github.com.
2. Click the **+** at the top right, then **New repository**.
3. Name it, for example, `YOUR-PODCAST-REPO`. Choose **Public** (podcast apps must be able to read it). Tick **Add a README file**. Click **Create repository**.
4. On the repository page click **Add file > Create new file**. Name the file `rss_feed.xml`.
5. Paste in the text below. Replace each `CHANGE-ME` part with your church's details, then click **Commit changes** and **Commit changes** again.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:a10="http://www.w3.org/2005/Atom">
  <channel>
    <title>CHANGE-ME Church Sermons</title>
    <link>https://CHANGE-ME-your-church-website</link>
    <description>CHANGE-ME: one or two sentences about your podcast.</description>
    <language>en-AU</language>
    <itunes:author>CHANGE-ME Church</itunes:author>
    <itunes:summary>CHANGE-ME: same as the description.</itunes:summary>
    <itunes:type>episodic</itunes:type>
    <itunes:explicit>false</itunes:explicit>
    <itunes:category text="Religion &amp; Spirituality">
      <itunes:category text="Christianity" />
    </itunes:category>
    <itunes:owner>
      <itunes:name>CHANGE-ME Church</itunes:name>
      <itunes:email>CHANGE-ME@example.com</itunes:email>
    </itunes:owner>
    <itunes:image href="https://raw.githubusercontent.com/YOUR-GITHUB-USERNAME/YOUR-PODCAST-REPO/main/podcast_logo.png" />
    <image>
      <url>https://raw.githubusercontent.com/YOUR-GITHUB-USERNAME/YOUR-PODCAST-REPO/main/podcast_logo.png</url>
      <title>CHANGE-ME Church Sermons</title>
      <link>https://CHANGE-ME-your-church-website</link>
    </image>
  </channel>
</rss>
```

6. Add your logo: click **Add file > Upload files**, drag in your logo, and **before you upload, rename it to exactly `podcast_logo.png`** (it must be a square PNG, 1400 to 3000 pixels). Click **Commit changes**.
7. Turn on **GitHub Pages**, which gives your feed a proper web address. In the repo click **Settings > Pages**. Under "Build and deployment" set **Source** to **Deploy from a branch**, **Branch** to `main`, **Folder** to `/ (root)`, then **Save**. After a couple of minutes your feed address will be:

   `https://YOUR-GITHUB-USERNAME.github.io/YOUR-PODCAST-REPO/rss_feed.xml`

   Write this address down. It is the web address you give to Apple Podcasts and others (see Step 13).

## Step 4. Create a GitHub access token

The token lets the app add episodes to your feed without your GitHub password.

1. On GitHub click your picture at the top right, then **Settings**.
2. Scroll down the left side and click **Developer settings**, then **Personal access tokens**, then **Fine-grained tokens**, then **Generate new token**.
3. **Token name:** `Podcast Manager`. **Expiration:** choose a long time (for example 1 year) and put a reminder in your calendar to replace it.
4. **Repository access:** choose **Only select repositories** and pick `YOUR-PODCAST-REPO`.
5. Under **Permissions > Repository permissions**, find **Contents** and set it to **Read and write**.
6. Click **Generate token**. Copy the long code that starts with `github_pat_` and keep it somewhere safe for Step 9. **GitHub only shows it once.** Never paste it into an email, chat or document.

## Step 5. Set up Google (the most fiddly step)

You will create a small "app" in your Google account so the Podcast Manager is allowed to put files in your Drive. Google's pages change their wording from time to time, so look for the closest match.

### 5a. Make a Drive folder for recordings
1. Go to https://drive.google.com, signed in as the church's Google account.
2. Click **New > New folder**. Name it `Podcast Recordings`.
3. Open the folder. Look at the address bar. The last part after `folders/` is the **folder ID**, for example `1AbCdEfGhIjKlMnOpQrStUvWxYz`. Write it down as `YOUR-DRIVE-FOLDER-ID`.

### 5b. Create the Google project
1. Go to https://console.cloud.google.com (same Google account). Accept the terms if asked.
2. Click the project picker at the top, then **New project**. Name it `Podcast Manager`. Click **Create**, then make sure that project is selected.
3. In the search bar type **Google Drive API**, open it, and click **Enable**.

### 5c. Set up the consent screen
1. Search for **OAuth consent screen** (it may now be called **Google Auth Platform**). Click **Get started** if you see it.
2. **App name:** `Podcast Manager`. **Support email:** your church email. Click **Next**.
3. **Audience / User type:** choose **External**. Click **Next**.
4. Enter your email as the contact, agree to the policy, and click **Create**.
5. Open **Audience** (or **OAuth consent screen > Test users**) and under **Test users** click **Add users**. Add the church Google account's email address. Save.
6. Important: while an app is in **Testing**, Google logs you out every 7 days. To avoid this, on the Audience page click **Publish app**, and confirm. The app only asks for access to files it creates itself, so Google does not need to review it. The first time you sign in you may see "Google hasn't verified this app". That is expected for your own app. Click **Advanced**, then **Go to Podcast Manager (unsafe)**.

### 5d. Create the sign-in key
1. Open **Credentials** (or **Clients**) and click **Create credentials > OAuth client ID** (or **Create client**).
2. **Application type:** choose **Desktop app**. Name it `Podcast Manager`. Click **Create**.
3. Click **Download JSON**. A file named something like `client_secret_123....json` downloads.
4. Rename it exactly to `google_app.json` and keep it somewhere private for now. **This file is a secret.**
5. Open `google_app.json` in Notepad (Windows) or TextEdit (Mac). Find the line starting `"redirect_uris"`. Change what is inside the square brackets so the line reads exactly:

```json
"redirect_uris": ["http://localhost:3000/api/auth/google/callback"]
```

   Save the file. Take care to keep all the quote marks and commas.

## Step 6. Download the app

1. Decide where it lives. We suggest your **home folder** (Mac) or the **C: drive** (Windows).
2. Open Terminal (Mac) or Command Prompt (Windows).
3. **Mac**, type these two lines, pressing Enter after each:

```
cd ~
git clone https://github.com/CasinoAdventist/Audio2Podcast
```

   **Windows**, type:

```
cd C:\
git clone https://github.com/CasinoAdventist/Audio2Podcast
```

4. **Your podcast feed downloads by itself.** After Step 7, when you save your settings (and each time the app starts), the app downloads your feed into a `Podcast` folder inside `Audio2Podcast`. It creates the folder if it is not there, and it never changes a folder that already has other files in it. If the download fails, the Settings page shows why and has a **Download the podcast feed now** button to try again.

   *Only if you prefer to do it yourself*, open Terminal (Mac) or Command Prompt (Windows) and run: `cd ~/Audio2Podcast` (Windows: `cd C:\Audio2Podcast`), then

```
git clone https://github.com/YOUR-GITHUB-USERNAME/YOUR-PODCAST-REPO Podcast
```

   Note: if it asks for a username and password for your own repo, you can press Ctrl+C to cancel. Use the `https://` address (not the `git@` one).
5. You will have one main folder, `Audio2Podcast` (the app), with your feed in a `Podcast` folder inside it. The app ignores that folder when it updates itself.
6. Run these lines to install what the app needs. **Mac:**

```
cd ~/Audio2Podcast
npm install
```

   **Windows:**

```
cd C:\Audio2Podcast
npm install
```

   Lines about "deprecated" or "vulnerabilities" are normal. Wait until it finishes.

## Step 7. Add your settings (the Settings page)

All your private settings (podcast folder, Google details, GitHub token) are kept in one file, `config/settings.json`, inside `Audio2Podcast`. It is **never uploaded to GitHub**, and you never need to edit it by hand: you fill it in on the app's **Settings** page.

1. Start the app (Step 8) and click **Settings** at the top of the main page (or open **http://localhost:3000/settings**).
2. **Podcast folder:** the `Podcast` folder inside `Audio2Podcast` (for example `/Users/YOUR-MAC-USERNAME/Audio2Podcast/Podcast` on a Mac, or `C:\Audio2Podcast\Podcast` on Windows). The Settings page suggests this folder when the box is empty: click **Use this folder**. A green tick confirms the folder and its feed file were found.
   **Podcast feed address:** your feed's GitHub address, for example `https://github.com/YOUR-GITHUB-USERNAME/YOUR-PODCAST-REPO`. It is filled in for you from your GitHub username and a repo called `Podcast`: change it if your feed has another name.
   Fill in the GitHub username and token (item 6) **before** you click Save, so the download can sign in.
3. **Time zone:** your church's time zone, for example `+10:00` (Queensland and NSW standard time), `+11:00` (summer time) or `-05:00`. It is a fixed offset, so change it by hand if your clocks change.
4. **Google Drive folder ID:** from Step 5.
5. **Google:** click **Choose file** under "Load from the file Google gave you" and pick the client file you downloaded in Step 5d, or type the client ID and secret in.
6. **GitHub:** enter your username and the access token from Step 4.
7. Click **Save**. Secret items (the client secret and the token) are never shown again: they appear as asterisks. To replace one, type the new value over the asterisks. Leave the asterisks alone to keep it.

If you used an older version of this app, your old `app.json`, `google_app.json`, `token.json` and `git-credentials` files are moved into `settings.json` automatically the first time it starts.

Keep `config/settings.json` **private**. Never email it, post it, or upload it to GitHub. If you ever do, see the troubleshooting section "A secret was exposed".

## Step 8. Start the app

**With the launcher (easiest):** open the `Audio2Podcast` folder, then the `launchers` folder.
- **Mac:** double-click **Start Podcast Manager.command**. If it says it is from an unidentified developer, right-click it, choose **Open**, then **Open**. If it says "permission denied", run `chmod +x ~/Audio2Podcast/launchers/*.command` once in Terminal.
- **Windows:** double-click **Start Podcast Manager.bat**. If it says "Windows protected your PC", click **More info**, then **Run anyway**.

A window opens and your web browser opens the page at **http://localhost:3000**. Keep the window open while you use the app. Close it (or press Control+C) to stop.

**Without the launcher:** open Terminal or Command Prompt, go to the folder (`cd ~/Audio2Podcast` or `cd C:\Audio2Podcast`) and type `npm start`.

## Step 9. Sign in to Google and GitHub

At the top of the page is a box called **Authentications**.

1. **Google:** click **Authenticate**. A Google page opens. Sign in as the church account. If you see "Google hasn't verified this app", click **Advanced > Go to Podcast Manager (unsafe)**. Click **Continue** or **Allow**. When it says "Authenticated successfully", go back to the main page and reload it. **Google** should now have a green tick.
2. **GitHub:** click **Sign in to GitHub**. In the pop-up enter your GitHub username and paste the access token from Step 4 (it is the long code that starts `github_pat_`). Do not use your normal GitHub password. Click **Sign in**. **GitHub** should get a green tick.

If either shows a red cross, the page tells you in plain words what to fix. Both ticks must be green before you upload.

## Step 10. Add a test episode

1. Use a short MP3 or M4A recording (WAV and FLAC files are not accepted. Export as MP3 or M4A first).
2. Fill in the speaker, sermon title, a short description, the date and time, and choose the audio file. Click **Upload**.
3. Watch the progress bar and the small log. When it says "All done", the episode is in your feed.
4. Open your feed address from Step 3 in a web browser. You should see the new episode near the top.
5. Click **Edit Past Episodes**, open the test episode and click **Delete** so it is not left in your real podcast. The audio stays in Google Drive.

## Step 11. Put the start button on your screen

**Mac**
1. Open Finder, go to your home folder, then **Audio2Podcast**, then **launchers**.
2. Right-click **Start Podcast Manager.command**, choose **Make Alias**, and drag the alias to the Desktop. Rename it "Podcast Manager".
3. Optional: drag the same file to the right-hand side of the Dock, next to the Trash.

**Windows**
1. Open File Explorer and go to `C:\Audio2Podcast\launchers`.
2. Right-click **Start Podcast Manager.bat**, choose **Show more options** (Windows 11), then **Send to > Desktop (create shortcut)**. Rename the shortcut "Podcast Manager".
3. Optional: right-click the shortcut and choose **Pin to Start**.

From now on, double-click it. It also checks for updates each time.

## Step 12. Updating the app later

The launcher updates the app every time you start it. If you ever need to do it by hand, open Terminal or Command Prompt and run:

```
cd ~/Audio2Podcast        (Windows: cd C:\Audio2Podcast)
git checkout -- package-lock.json
git pull
npm install
```

Then start the app again.

## Step 13. Give your feed to Apple Podcasts and others

1. Use the feed address from Step 3 (the `github.io` one).
2. Apple Podcasts: go to https://podcastsconnect.apple.com, sign in with an Apple Account, click **+ > New Show > Add a show with an RSS feed**, and paste the address. Apple tells you if anything needs fixing.
3. Spotify: https://creators.spotify.com. Add your feed the same way.

Apple and Spotify check and approve the feed, which can take a day or two. After that, new episodes appear on their own within a few hours of you adding them.

---

## Keep your secrets safe

- `config/settings.json` (which holds your Google client secret, Google sign-in and GitHub token) is a **secret**. They give access to your church's Google Drive and podcast.
- The `config` folder is on the "do not upload" list, so normal use never uploads it. **Never** use GitHub's "Upload files" button on anything from the `config` folder.
- Do not share screenshots that show your token or the contents of those files.
- Keep the feed repo public, but keep the app's folder and settings on the church computer only.
- If someone leaves the team, replace the GitHub token (Step 4) and the Google client secret (see below).

---

## Troubleshooting

**"command not found: node" or "node is not recognized"**
Node.js is not installed, or the window was open when you installed it. Do Step 1, then close and reopen Terminal or Command Prompt.

**`git pull` says "Your local changes to the following files would be overwritten ... package-lock.json"**
This is harmless. Run `git checkout -- package-lock.json` and then `git pull` again. The launcher does this for you automatically.

**The app crashes at start with something like "Cannot read properties of undefined (reading 'prototype')"**
This happened with the very newest Node.js. Update the app (`git pull`, `npm install`). If it persists, install the **LTS** version of Node (Step 1).

**"npm error ... Could not read package.json" / "ENOENT"**
You are in the wrong folder. Type `cd ~/Audio2Podcast` (Mac) or `cd C:\Audio2Podcast` (Windows) first, then retry. Or use the launcher, which does this for you.

**"The page says a setting is missing**
Open the **Settings** page (Step 7) and fill it in.

**I cannot connect to http://localhost:3000**
The app is not running. Look at the launcher window for a message. Also check you typed `http://` (not `https://`).

**"Error 403: access_denied" or "app has not completed the Google verification" when signing in to Google**
The Google account is not listed as a **Test user** (Step 5c) or the app is not published. Add the account or publish the app. If you see "Google hasn't verified this app", click **Advanced > Go to Podcast Manager (unsafe)**.

**"redirect_uri_mismatch" when signing in to Google**
The Google redirect address is wrong. It must read exactly `http://localhost:3000/api/auth/google/callback` (Step 5d). Fix it on the Settings page and click Save.

**Google worked last week but now it shows a red cross again**
If the app is still in **Testing**, Google signs it out every 7 days. Publish the app (Step 5c) or just click Authenticate again.

**GitHub shows a red cross**
Read the message under it. Common causes: the folder in `feedRepo` is wrong or was not downloaded (Step 6); you typed your email instead of your GitHub **username**; you used a password instead of the **token**; the token has expired; or the token does not have **Contents: Read and write** for your podcast repo (Step 4).

**"Permission denied" or the upload stops at "sending it to GitHub"**
The GitHub sign-in is missing or expired. Click **Sign in to GitHub** and enter a new token.

**A message says the Drive folder was not found, or a "File not found" error appears**
Check the Drive folder ID on the Settings page. The folder must belong to (or be shared with) the Google account you signed in with.

**A secret was exposed** (for example, `google_app.json` was uploaded to GitHub, or GitHub emailed you about an exposed secret)
1. In Google Cloud, open the OAuth client, click **Add secret**, then disable and delete the old secret. Download the new JSON and repeat Step 5d.
2. In GitHub, delete the file from the repository (open it, click **...** then **Delete file**).
3. Close GitHub's alert (**Security > Secret scanning**, mark it **Revoked**).
4. If a GitHub token was exposed, delete it at GitHub **Settings > Developer settings** and create a new one (Step 4).

**An error says "Error 1009" or "the files are too big"**
The audio and resources limits are 1 GB each. Files over 1 GB should be uploaded to the Drive folder by hand, named like `2026-12-27 Speaker - Title.mp3` (the date, speaker and title as on the form). Then fill in the form, leave the audio file empty and click Upload: the app finds the file in Drive and asks "Use existing?". Otherwise use a smaller or more compressed MP3.

**Apple Podcasts rejects the feed address**
Use the `github.io` address from Step 3, not the `raw.githubusercontent.com` one. Open the address in a browser first: it should show your feed text. If it shows "404", GitHub Pages is not on yet (Step 3, item 7). Make sure the logo is square, 1400 to 3000 pixels, and is reachable. Delete any test episodes. Episodes must not be dated in the future.

**An episode link in "Edit Past Episodes" shows a red cross**
Read the note beside it. "Private" means the Drive file must be set to "Anyone with the link can view". "Google shows a warning page" means the file is very large, and podcast apps cannot play it. Upload a smaller version.

**I want to change the church name in the page heading**
Open the **Settings** page and change **Organisation name**, then click **Save**. Every page heading reads "Podcast Management - " followed by that name.

---

## Quick checklist

- [ ] Node.js (LTS) installed
- [ ] Git installed
- [ ] Podcast repo created, `rss_feed.xml` and `podcast_logo.png` added, GitHub Pages on
- [ ] GitHub fine-grained token created (Contents: Read and write)
- [ ] Google Drive folder created, folder ID noted
- [ ] Google project, Drive API, consent screen (test user added, app published), Desktop OAuth client
- [ ] Settings page filled in and saved
- [ ] App downloaded, `npm install` done
- [ ] Google and GitHub both show green ticks
- [ ] Test episode uploaded, checked in the feed, and deleted
- [ ] Launcher on the Desktop or Dock
- [ ] Feed address given to Apple Podcasts and Spotify
