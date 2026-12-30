#!/bin/bash
# Double-click this file on a Mac to start the Casino Podcast Manager.
# It updates the app, starts it, and opens it in your web browser.
# To stop it: press Control+C in this window, or just close the window.

cd "$(dirname "$0")/.." || { echo "Could not find the app folder."; read -n 1 -s -r -p "Press any key to close."; exit 1; }
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

URL="http://localhost:3000"
clear
echo "=========================================="
echo "   Casino Adventist - Podcast Management"
echo "=========================================="
echo

pause_and_exit() {
    echo
    read -n 1 -s -r -p "Press any key to close this window."
    echo
    exit "${1:-0}"
}

if ! command -v node >/dev/null 2>&1; then
    echo "Node.js is not installed on this Mac."
    echo "Install the LTS version from https://nodejs.org, then double-click this file again."
    pause_and_exit 1
fi

# Already running? Then just open the page.
if lsof -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1; then
    echo "The Podcast Manager is already running. Opening it in your browser..."
    open "$URL"
    sleep 2
    exit 0
fi

if [ ! -f config/app.json ]; then
    echo "The setup file config/app.json is missing, so the app cannot start."
    echo "See the setup steps, or ask whoever set this up."
    pause_and_exit 1
fi

if command -v git >/dev/null 2>&1 && [ -d .git ]; then
    echo "Checking for updates..."
    # Getting things ready (below) can rewrite package-lock.json, which would block the next
    # update. Put that one file back first. The config folder is never touched.
    git checkout -- package-lock.json >/dev/null 2>&1
    if git pull --ff-only; then
        echo "Up to date."
    else
        echo
        echo "(The update could not be applied this time. This is not a problem: the app will"
        echo " start with the version already on this Mac. If it keeps happening, ask your"
        echo " helper to run the update by hand.)"
    fi
    echo
fi

echo "Getting things ready (this is quick after the first time)..."
if ! npm install --no-audit --no-fund --loglevel=error; then
    echo
    echo "Something went wrong getting things ready. Check this Mac is online, then try again."
    pause_and_exit 1
fi
echo

# Open the browser once the app is answering.
(
    for i in $(seq 1 30); do
        if curl -s -o /dev/null "$URL"; then open "$URL"; exit 0; fi
        sleep 1
    done
) &

echo "Starting the Podcast Manager. Your browser will open in a moment."
echo "Keep this window open while you use it."
echo "To stop: press Control+C, or close this window."
echo "------------------------------------------"
npm start
STATUS=$?
echo "------------------------------------------"
if [ $STATUS -ne 0 ]; then
    echo "The Podcast Manager stopped because of a problem (see the messages above)."
else
    echo "The Podcast Manager has stopped."
fi
pause_and_exit $STATUS
