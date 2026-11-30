/* Toonzi 2D as a desktop app (or an icon on a phone's home screen): the web app, installed. Nothing to download.
   - manifest.webmanifest + sw.js: sw.js keeps a full copy of the editor (every file in offline.json and in index.html,
     and the fonts) the moment it is registered, so the app opens and works without the internet. This file registers
     sw.js when the editor runs from a web address (not inside another page, not the one-file editor).
   - The browser's install offer is caught as early as possible (a line in index.html's head keeps it in
     window.__tzInstall): Logo › Desktop app (on a phone: Add to home screen) opens the browser's own "Install app?" box.
     Without an offer (it was dismissed, or the browser has none) a short note shows exactly which button to press
     (Chrome / Edge: the install button at the end of the address bar; Safari: File › Add to Dock; iPhone: Share › Add to Home Screen).
     Chrome and Edge open the installed app in its own window right after installing: that is the app.
   - Once installed (or inside the app) the menu item is gone. .json projects open with the installed app (Open with).
   Updates: the offline copy always asks the website first, so a new version arrives by itself; when one does while the
   editor is open, a note offers to reload (the installed app checks again every hour).
   SB.desktop = { install, installed(), canInstall(), show(), phone(), offlineReady() } */
'use strict';
(function (SB) {
  const h = SB.util.h, own = document.currentScript && document.currentScript.src; // inlined (one-file editor, artifact): no worker
  const web = /^https?:$/.test(location.protocol), top = (() => { try { return window.top === window; } catch (e) { return false; } })();
  const embed = /[?&]embed\b/.test(location.search);
  // installed on this computer: remembered (the browser stops offering to install an app that is installed, and offers again once it is removed)
  const KEY = 'toonzi.installed', mark = on => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) {} }, marked = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
  let offer = window.__tzInstall || null; // caught early by index.html's head (it can come before this file loads)
  if (offer) mark(false);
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
  const PUBLIC = 'https://idont12.github.io/toonzi-2d/', ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  /** A phone or tablet: the menu offers an icon on the home screen instead of a desktop app. */
  const phone = () => ios || /Android|Mobi/i.test(ua);
  const edge = /Edg\//.test(ua), chromey = /Chrome\//.test(ua) && !/OPR\//.test(ua), safari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);
  /** The copy for working offline is complete (sw.js marks it). */
  async function offlineReady() { try { if (!('caches' in window)) return false; for (const k of await caches.keys()) if (/^toonzi-/.test(k) && await (await caches.open(k)).match('offline-ready')) return true; } catch (e) {} return false; }
  // the address bar's install button, drawn the way Chrome and Edge show it
  const ICON_CHROME = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M9 21h6M12 7.5v6M9.4 11l2.6 2.6 2.6-2.6"/></svg>';
  const ICON_EDGE = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 3v7M14 6.5h7"/></svg>';
  const SHARE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
  const bar = icon => h('div.inst-bar', { 'aria-hidden': 'true' }, h('span.inst-lock', null, '🔒'), h('span.inst-url', null, location.host + location.pathname), h('span.inst-btn', { html: icon }), h('span.inst-star', null, '☆'));
  const offlineLine = () => { const p = h('p.inst-off', null, 'Checking the copy for working offline…'); offlineReady().then(ok => { p.textContent = ok ? '✓ Works offline: everything the app needs is saved on this computer.' : 'It works offline once it is installed (the copy is saved the first time it opens).'; }); return p; };
  /** Install: the browser's own install box when it has one; otherwise a short note that shows which button to press. */
  async function install() {
    if (installed()) return SB.toast('Toonzi 2D is already installed: open it from your apps.');
    const here = web && top && !embed && own;
    if (offer && here) { const o = offer; offer = null; window.__tzInstall = null; // a browser's offer can be used once
      try { o.prompt(); const r = await o.userChoice; if (r && r.outcome === 'accepted') { mark(true); SB.toast(phone() ? 'Toonzi 2D is on your home screen. It works without the internet too.' : 'Installed. It opens in its own window now; next time, open Toonzi 2D from your apps. It works without the internet too.'); } return; }
      catch (e) { /* no box after all: the note below */ } }
    let title = phone() ? 'Add Toonzi 2D to your home screen' : 'Install Toonzi 2D on this computer', body;
    if (!here) body = [h('p', null, 'Open the editor from its own web address, then choose this again: ', h('a', { href: PUBLIC, target: '_blank', rel: 'noopener' }, PUBLIC))];
    else if (ios) body = [h('p.inst-step', null, h('b', null, '1. '), 'Tap ', h('span.inst-ico', { html: SHARE }), h('b', null, ' Share'), ' (at the bottom of Safari, or at the top on an iPad).'), h('p.inst-step', null, h('b', null, '2. '), 'Choose ', h('b', null, 'Add to Home Screen'), ', then ', h('b', null, 'Add'), '.')];
    else if (phone()) body = [h('p.inst-step', null, h('b', null, '1. '), 'Open the browser menu ', h('b', null, '⋮'), '.'), h('p.inst-step', null, h('b', null, '2. '), 'Choose ', h('b', null, 'Add to Home screen'), ' (or ', h('b', null, 'Install app'), ').')];
    else if (chromey || edge) body = [
      h('p', null, h('b', null, 'Click this button'), ' at the right end of the address bar, then ', h('b', null, 'Install'), ':'), bar(edge ? ICON_EDGE : ICON_CHROME),
      h('p.hint', null, edge ? 'No button there? Menu ⋯ › Apps › Install this site as an app.' : 'No button there? Menu ⋮ › Cast, save and share › Install page as app…'),
      h('p.hint', null, `${edge ? 'Edge' : 'Chrome'} then opens Toonzi 2D in its own window: that is the app (you can close this tab). Next time, open it from your apps: Start menu, Launchpad or Dock.`)];
    else if (safari) body = [h('p', null, 'In Safari on a Mac: ', h('b', null, 'File › Add to Dock'), '.')];
    else body = [h('p', null, 'This browser can’t install apps. Open the editor in Chrome or Edge and choose this again.')];
    const d = SB.dialog.sheet([h('h2', null, title), ...body, here ? offlineLine() : null, h('div.sheet-actions', null, h('button.btn.primary', { type: 'button', onclick: () => d.close() }, 'OK'))].filter(Boolean), { size: 'sm' });
  }
  SB.desktop = { install, installed, canInstall: () => !!offer, show: () => !installed(), phone, offlineReady };
})(window.SB);
