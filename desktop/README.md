# Toonzi 2D desktop app

Two ways to have Toonzi 2D as an app on your computer:

**1. Install it from the browser (easiest, nothing to build).** Open the editor (https://idont12.github.io/toonzi-2d/ or your own copy) in Chrome or Edge and press the install button at the right end of the address bar (or Logo menu › Desktop app (its own window)…). On a Mac in Safari: File › Add to Dock. It gets its own window and icon, works offline after the first visit, and opens `.json` projects.

**2. A real desktop program (this folder, Electron).** Download the installer for Windows (.exe), Mac (.dmg) or Linux (.AppImage) from the [Releases page](https://github.com/idont12/toonzi-2d/releases/latest), or build it yourself. Building needs [Node.js](https://nodejs.org) 18 or newer.

```sh
cd desktop
npm install          # once: downloads Electron
npm start            # runs Toonzi 2D in its own window, from the editor next to this folder
npm run dist         # makes an installer in desktop/dist/ for this computer
                     # (dist:win → .exe, dist:mac → .dmg (on a Mac), dist:linux → AppImage)
```

The program serves the editor's files from your own computer (only to itself, at 127.0.0.1) and shows them in a window, so it works without the internet (fonts fall back to the system's when offline). Links to other sites open in your normal browser. Opening a `.json` project with the installed program opens it in the editor.

Your work is kept like in the browser: Recent projects and settings stay in the program between runs; Save project makes a `.json` file.

**Updates.** The program keeps its editor up to date by itself: when it starts (and from Help › Check for updates) it asks the website which version is out; if that is newer, it downloads it once, keeps it in its own folder and offers to restart. Your projects and settings stay. The installed web app (way 1) updates the same way: a note offers to reload when a new version arrives.

**Making the installers for the Releases page.** `.github/workflows/desktop.yml` builds all three on GitHub: push a tag that starts with `v` (for example `v88`; in GitHub Desktop: Repository › Create tag, then Push), and the installers appear on a new release. Without a tag, Actions › Desktop app › Run workflow builds them as downloads of that run. The Mac and Windows installers are not signed, so the first time the system asks whether to open them (Mac: right-click › Open; Windows: More info › Run anyway).
