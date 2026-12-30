# Starting the Podcast Manager without Terminal

Double-click the launcher for your computer. It checks for updates, starts the app, and opens
http://localhost:3000 in your web browser. A window stays open showing what the app is doing
(and any problems). **Keep that window open while you use the app. To stop the app, close the window
or press Control+C (Ctrl+C on Windows).**

If the app is already running, double-clicking again just opens the page.

You still need the one-time setup (Node.js installed, the app downloaded, the `config` folder filled in).

## Mac: `Start Podcast Manager.command`

1. Open **Finder**, click your **home folder** (the house icon), then **Audio2Podcast**, then **launchers**.
2. Double-click **Start Podcast Manager.command**.

**If a message says it is from an unidentified developer, or cannot be opened:** right-click (or hold
Control and click) the file, choose **Open**, then click **Open** again. You only need to do this once.

**If it says "permission denied":** open Terminal once and run
`chmod +x ~/Audio2Podcast/launchers/*.command`, then try again.

**Put it on the Desktop:** right-click the file, choose **Make Alias**, then drag the alias that appears
onto the Desktop. You can rename it to "Podcast Manager".

**Put it in the Dock:** drag the file to the right-hand side of the Dock, next to the Trash.

macOS may ask whether Terminal can access files in your folders the first time. Click **OK**.

## Windows: `Start Podcast Manager.bat`

1. Open **File Explorer** and go to the **Audio2Podcast** folder, then **launchers**.
2. Double-click **Start Podcast Manager.bat**.

**If it says "Windows protected your PC":** click **More info**, then **Run anyway**. You only need to do this once.

**Put it on the Desktop:** right-click the file, choose **Show more options** (Windows 11), then
**Send to > Desktop (create shortcut)**. You can rename the shortcut to "Podcast Manager".

**Pin it to the taskbar or Start:** right-click the Desktop shortcut and choose **Pin to Start**.

Windows may show a firewall prompt for Node.js the first time. The app only listens on this
computer, so you can click **Cancel** (or Allow on private networks); it will still work.

## If something goes wrong

- *"Node.js is not installed"*: install the LTS version from https://nodejs.org and try again.
- *"config/app.json is missing"*: the setup step for the `config` folder has not been done on this computer.
- *The page does not open*: open http://localhost:3000 yourself. If it still fails, copy the text in the launcher window and send it to whoever looks after the app.
