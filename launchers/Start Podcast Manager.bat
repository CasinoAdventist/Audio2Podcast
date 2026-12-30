@echo off
rem Double-click this file on Windows to start the Casino Podcast Manager.
rem It updates the app, starts it, and opens it in your web browser.
rem To stop it: press Ctrl+C in this window, or just close the window.

title Casino Podcast Manager
cd /d "%~dp0.."
if errorlevel 1 (
    echo Could not find the app folder.
    pause
    exit /b 1
)

echo ==========================================
echo    Casino Adventist - Podcast Management
echo ==========================================
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo Node.js is not installed on this computer.
    echo Install the LTS version from https://nodejs.org, then double-click this file again.
    echo.
    pause
    exit /b 1
)

rem Already running? Then just open the page.
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul 2>nul
if not errorlevel 1 (
    echo The Podcast Manager is already running. Opening it in your browser...
    start "" "http://localhost:3000"
    timeout /t 3 >nul
    exit /b 0
)

if not exist "config\app.json" (
    echo The setup file config\app.json is missing, so the app cannot start.
    echo See the setup steps, or ask whoever set this up.
    echo.
    pause
    exit /b 1
)

where git >nul 2>nul
if not errorlevel 1 (
    if exist ".git" (
        echo Checking for updates...
        rem Getting things ready ^(below^) can rewrite package-lock.json, which would block the
        rem next update. Put that one file back first. The config folder is never touched.
        git checkout -- package-lock.json >nul 2>nul
        git pull --ff-only
        if errorlevel 1 (
            echo.
            echo ^(The update could not be applied this time. This is not a problem: the app will
            echo  start with the version already on this computer. If it keeps happening, ask
            echo  your helper to run the update by hand.^)
        ) else (
            echo Up to date.
        )
        echo.
    )
)

echo Getting things ready ^(this is quick after the first time^)...
call npm install --no-audit --no-fund --loglevel=error
if errorlevel 1 (
    echo.
    echo Something went wrong getting things ready. Check this computer is online, then try again.
    echo.
    pause
    exit /b 1
)
echo.

rem Open the browser a few seconds after the app starts.
start "" /min cmd /c "ping -n 6 127.0.0.1 >nul & start http://localhost:3000"

echo Starting the Podcast Manager. Your browser will open in a moment.
echo Keep this window open while you use it.
echo To stop: press Ctrl+C, or close this window.
echo ------------------------------------------
call npm start
set STATUS=%errorlevel%
echo ------------------------------------------
if not "%STATUS%"=="0" (
    echo The Podcast Manager stopped because of a problem ^(see the messages above^).
) else (
    echo The Podcast Manager has stopped.
)
echo.
pause
exit /b %STATUS%
