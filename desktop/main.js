/* Toonzi 2D as a desktop program (Electron). It serves the editor's files from this computer (serve.js) and shows them
   in a window. Run it: npm install, then npm start. Make an installer: npm run dist (see README.md).
   Uses the newest editor it has: the one next to this folder (..) while you work on it, the copy in app/ (npm run copy)
   once packed, or a newer one it downloaded by itself (update.js: it checks the website when it starts, and Help ›
   Check for updates). */
'use strict';
const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path'), fs = require('fs'), { serve } = require('./serve'), up = require('./update');
const BUNDLED = fs.existsSync(path.join(__dirname, 'app', 'index.html')) ? path.join(__dirname, 'app') : path.join(__dirname, '..');
const STORE = path.join(app.getPath('userData'), 'editor'); // newer editors it downloaded
const cur = up.newest(BUNDLED, STORE), ROOT = cur.dir;
const PORT = 47286; // a fixed port keeps the editor's saved work (Recent projects, settings) between runs
let base = null;

function win(file) {
  const w = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'Toonzi 2D', backgroundColor: '#FFFFFF', icon: path.join(ROOT, 'assets', 'icon-512.png'), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true } });
  // links to other sites open in the normal browser; pop-ups of the editor itself (a preview, the docs) stay in the app
  w.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith(base)) return { action: 'allow' }; shell.openExternal(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(base)) { e.preventDefault(); shell.openExternal(url); } });
  w.loadURL(base + 'index.html?app' + (file ? '&open=' + encodeURIComponent('/__file?p=' + encodeURIComponent(file)) : ''));
  return w;
}
const fileArg = argv => argv.slice(1).find(a => /\.json$/i.test(a) && fs.existsSync(a));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (e, argv) => win(fileArg(argv)));
  app.whenReady().then(async () => {
    const help = { label: 'Help', submenu: [{ label: 'Check for updates…', click: () => updates(true) }, { label: `Toonzi 2D ${cur.v || ''}`, enabled: false }, { label: 'Documentation', click: () => shell.openExternal('https://idont12.github.io/toonzi-2d/docs/') }] };
    Menu.setApplicationMenu(Menu.buildFromTemplate(process.platform === 'darwin' ? [{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'windowMenu' }, help] : [{ label: 'File', submenu: [{ role: 'quit' }] }, { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] }, help])); // Windows, Linux: Alt shows it
    // a project opened with the app (Open with › Toonzi 2D, or dropped on its icon): handed to the editor's ?open=
    const opened = (req, res) => {
      if (!req.url.startsWith('/__file?')) return false; const p = new URL(req.url, 'http://x').searchParams.get('p');
      if (!p || !/\.json$/i.test(p)) { res.writeHead(404); res.end(); return true; }
      fs.readFile(p, (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(buf); });
      return true;
    };
    let s; try { s = await serve(ROOT, PORT, opened); } catch (e) { s = await serve(ROOT, 0, opened); } // the port is taken: any free one
    base = `http://127.0.0.1:${s.port}/`;
    win(fileArg(process.argv));
    setTimeout(() => updates(false), 5000); // a newer editor on the website? (quietly, when online)
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) win(); });
  });
  /** A newer editor: download it, then offer to restart (manual: also say when there's nothing new). */
  let checking = false;
  async function updates(manual) {
    if (checking) return; checking = true;
    try {
      const r = await up.check(STORE, cur.v, cur.dir);
      if (r.dir && r.v > cur.v) { const { response } = await dialog.showMessageBox({ type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, message: `Toonzi 2D ${r.v} is ready`, detail: 'Restart to use the new version. Your projects and settings stay as they are.' }); if (response === 0) { app.relaunch(); app.exit(0); } }
      else if (manual) dialog.showMessageBox({ type: 'info', message: r.offline ? 'Couldn’t reach the website to check for a new version.' : `You have the newest Toonzi 2D (${cur.v}).` });
    } catch (e) { if (manual) dialog.showMessageBox({ type: 'warning', message: 'The update didn’t download.', detail: String(e.message || e) }); }
    finally { checking = false; }
  }
  app.on('open-file', (e, p) => { e.preventDefault(); if (base) win(p); }); // macOS
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
