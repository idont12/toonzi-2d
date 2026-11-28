/* Toonzi 2D as a desktop app: an installable web app (no program to download).
   - manifest.webmanifest + sw.js (a copy of the editor's files, so it opens offline). This file registers sw.js when the
     editor runs from a web address (not inside another page, not the one-file editor), keeps the browser's install offer,
     and opens .json projects the system hands to the installed app (Open with › Toonzi 2D).
   - Logo › Install as a desktop app: opens the browser's own "Install app?" box right away (Chrome, Edge), like Construct 3.
     Where the browser has no such box (Safari, Firefox, inside another page) a short note says how. Once it is installed
     (or you are in the app) the menu item is gone.
   Updates: the offline copy always asks the website first, so a new version arrives by itself; when one does while the
   editor is open, a note offers to reload (the installed app checks again every hour).
   SB.desktop = { install, installed(), canInstall(), show() } */
'use strict';
(function (SB) {
  const h = SB.util.h, own = document.currentScript && document.currentScript.src; // inlined (one-file editor, artifact): no worker
  const web = /^https?:$/.test(location.protocol), top = (() => { try { return window.top === window; } catch (e) { return false; } })();
  const embed = /[?&]embed\b/.test(location.search);
  // installed on this computer: remembered (the browser stops offering to install an app that is installed, and offers again once it is removed)
  const KEY = 'toonzi.installed', mark = on => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) {} }, marked = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  let offer = null;
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; mark(false); });
  addEventListener('appinstalled', () => { offer = null; mark(true); SB.toast && SB.toast('Toonzi 2D is installed: open it from your apps (Start menu, Launchpad, Dock or desktop).'); });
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

  const standalone = () => matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone === true;
  if (standalone()) mark(true);
  /** Running as the installed app, or installed on this computer (and the browser isn't offering to install it). */
  const installed = () => standalone() || (!offer && marked());
  const PUBLIC = 'https://idont12.github.io/toonzi-2d/';
  /** Install: the browser's own install box when it has one; otherwise a short note on how. */
  async function install() {
    if (installed()) return SB.toast('Toonzi 2D is already installed: open it from your apps.');
    if (offer) { const o = offer; offer = null; o.prompt(); const r = await o.userChoice.catch(() => null); if (r && r.outcome === 'accepted') mark(true); else offer = o; return; }
    const safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent), here = web && top && !embed && own;
    const how = !here ? [h('p', null, 'Open the editor from its web address in Chrome or Edge, then choose this again: ', h('a', { href: PUBLIC, target: '_blank', rel: 'noopener' }, PUBLIC))]
      : safari ? [h('p', null, 'In Safari on a Mac: File › Add to Dock.')]
      : [h('p', null, 'This browser can’t install it. Open the editor in Chrome or Edge and choose this again. If you already installed it, open it from your apps.')];
    const d = SB.dialog.sheet([h('h2', null, 'Install Toonzi 2D'), ...how, h('div.sheet-actions', null, h('button.btn.primary', { type: 'button', onclick: () => d.close() }, 'OK'))], { size: 'sm' });
  }
  SB.desktop = { install, installed, canInstall: () => !!offer, show: () => !installed() };
})(window.SB);
