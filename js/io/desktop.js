/* Toonzi 2D as a desktop app.
   - Installable web app: manifest.webmanifest + sw.js (a copy of the editor's files, so it opens offline). This file
     registers sw.js when the editor runs from a web address (not inside another page, not the one-file editor), keeps
     the browser's install offer, and opens .json projects the system hands to the installed app (Open with › Toonzi 2D).
   - Logo › Install as a desktop app…: installs right away where the browser allows it (Chrome, Edge), otherwise says how
     (Safari: File › Add to Dock), and points to desktop/ (an Electron app you can build into an installer).
   Updates: the offline copy always asks the website first, so a new version arrives by itself; when one does while the
   editor is open, a note offers to reload (the installed app checks again every hour).
   SB.desktop = { install, installed(), canInstall() } */
'use strict';
(function (SB) {
  const h = SB.util.h, own = document.currentScript && document.currentScript.src; // inlined (one-file editor, artifact): no worker
  const web = /^https?:$/.test(location.protocol), top = (() => { try { return window.top === window; } catch (e) { return false; } })();
  const embed = /[?&]embed\b/.test(location.search), electron = /Electron/.test(navigator.userAgent);
  let offer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; });
  addEventListener('appinstalled', () => { offer = null; SB.toast && SB.toast('Toonzi 2D is installed: open it from your apps (Start menu, Launchpad, Dock or desktop).'); });
  if (own && web && top && !embed && 'serviceWorker' in navigator && !/[?&]nosw\b/.test(location.search))
    addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(reg => {
      const had = !!navigator.serviceWorker.controller; let told = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || told) return; told = true; updated(); }); // a new version took over
      setInterval(() => reg.update().catch(() => {}), 3600e3);
    }).catch(e => console.warn('Offline copy unavailable:', e.message || e)));
  /** A new version arrived: offer to reload (after saving, which the app does on its own). */
  function updated() {
    const bar = h('div.upd-note', { role: 'status' }, h('span', null, 'Toonzi 2D was updated.'), h('button.btn.sm.primary', { type: 'button', onclick: () => { Promise.resolve(SB.project && SB.project.autosave && SB.project.autosave()).catch(() => {}).then(() => location.reload()); } }, 'Reload'), h('button.btn.sm.ghost', { type: 'button', onclick: () => bar.remove() }, 'Later'));
    document.body.appendChild(bar);
  }
  // a .json project opened with the installed app
  if ('launchQueue' in window) window.launchQueue.setConsumer(async p => {
    const f = p.files && p.files[0]; if (!f) return;
    const go = async () => { try { await SB.project.openFile(await f.getFile()); } catch (e) { SB.toast(e.message || 'Couldn’t open that file.'); } };
    if (SB.ready) go(); else { const t = setInterval(() => { if (SB.ready) { clearInterval(t); go(); } }, 200); }
  });

  const installed = () => electron || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
  const PUBLIC = 'https://idont12.github.io/toonzi-2d/';
  async function install() {
    if (installed()) return SB.dialog.ask('Toonzi 2D desktop app', electron ? 'You are in the desktop program. It updates itself (Help › Check for updates). Open another window to work on two projects side by side.' : 'You are in the installed app. New versions arrive by themselves; a note offers to reload. Open another window to work on two projects side by side.', [{ v: 1, label: 'Open another window', primary: true }]).then(v => { if (v) window.open(location.href.split('#')[0], '_blank', 'popup=yes,width=1400,height=900'); });
    const prompt = async () => { const o = offer; offer = null; s.close(); o.prompt(); const r = await o.userChoice.catch(() => null); if (r && r.outcome === 'accepted') SB.toast('Installing Toonzi 2D…'); };
    /** Its own window right now (no tabs or address bar, like an app), for this visit; your work is shared with the tab. */
    const popup = () => { const w = Math.min(screen.availWidth, 1440), hh = Math.min(screen.availHeight, 900), u = new URL(location.href); u.searchParams.set('nostart', ''); const win = window.open(u.toString(), 'toonzi-app', `popup=yes,width=${w},height=${hh},left=${Math.max(0, (screen.availWidth - w) / 2)},top=${Math.max(0, (screen.availHeight - hh) / 2)}`); if (win) { s.close(); SB.toast('Toonzi 2D opened in its own window. Save there; this tab can be closed.'); } else SB.toast('The browser blocked the new window: allow pop-ups for this site, then try again.'); };
    const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent), here = web && top && !embed && own;
    const s = SB.dialog.sheet([h('h2', null, 'Toonzi 2D as a desktop app'),
      h('p.sub', null, 'Installed, it opens in its own window from your apps (Start menu, Launchpad, Dock), works without the internet after the first visit, and opens .json projects. Your projects stay on your computer as before.'),
      h('div.dsk', null,
        here ? null : h('p', null, h('b', null, 'First open the editor from its web address: '), h('a', { href: PUBLIC, target: '_blank', rel: 'noopener' }, PUBLIC), ' (or your own copy), then come back here.'),
        h('p', null, h('b', null, 'Chrome or Edge (Windows, Mac, Linux, ChromeOS): '), 'the install button at the right end of the address bar, or the ⋮ menu › Cast, save and share › Install page as app (Edge: … › Apps › Install this site as an app).'),
        h('p', null, h('b', null, 'Safari on a Mac: '), safari ? 'File › Add to Dock.' : 'open the editor in Safari, then File › Add to Dock.'),
        h('p', null, h('b', null, 'A full desktop program (Windows .exe, Mac .dmg, Linux AppImage): '), 'download the installer from ', h('a', { href: 'https://github.com/idont12/toonzi-2d/releases/latest', target: '_blank', rel: 'noopener' }, 'the Releases page'), '. It updates itself when a new version is out (Help › Check for updates). Or build it yourself: the desktop folder of the code (', h('code', null, 'npm install'), ', ', h('code', null, 'npm start'), ').'),
        h('p', null, h('b', null, 'Updates: '), 'the installed web app gets each new version by itself; when one arrives while it’s open, a note offers to reload.')),
      h('div.sheet-actions', null, h('button.btn.ghost', { type: 'button', onclick: () => s.close() }, 'Close'), web && !embed ? h('button.btn', { type: 'button', title: 'A window of its own right now, without tabs or an address bar', onclick: popup }, 'Open in its own window') : null, offer && here ? h('button.btn.primary', { type: 'button', onclick: prompt }, 'Install the app') : null)], { size: 'mid' });
  }
  SB.desktop = { install, installed, canInstall: () => !!offer };
})(window.SB);
