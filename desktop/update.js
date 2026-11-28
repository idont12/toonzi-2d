/* The desktop program keeps its editor up to date by itself. On start (and from the menu) it asks the website which
   version is out (the ?v= number in its index.html). When that is newer than the editor it has, it downloads the code
   from GitHub once (one zip), unpacks the editor into its own folder (userData/editor/<version>) and offers to restart.
   Your projects, Recent projects and settings stay: the editor keeps the same address (127.0.0.1) between versions.
   No internet: it simply keeps the version it has. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SITE = 'https://idont12.github.io/toonzi-2d/', ZIP = 'https://codeload.github.com/idont12/toonzi-2d/zip/refs/heads/main';
const KEEP = /^(index\.html|manifest\.webmanifest|sw\.js|LICENSE|llms\.txt|AGENTS\.md|(assets|css|js|vendor|examples|tutorials|docs|ai)\/.+)$/; // what the editor needs

/** The version of an editor folder (the ?v= in its index.html), or 0. */
function versionOf(dir) { try { const m = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').match(/\?v=(\d+)/); return m ? +m[1] : 0; } catch (e) { return 0; } }
/** The newest editor: the one that came with the program, or a newer one it downloaded. */
function newest(bundled, store) {
  let best = { dir: bundled, v: versionOf(bundled) };
  try { for (const d of fs.readdirSync(store)) { const dir = path.join(store, d); if (!fs.existsSync(path.join(dir, '.complete'))) continue; const v = versionOf(dir); if (v > best.v) best = { dir, v }; } } catch (e) { /* none yet */ }
  return best;
}
async function get(url, ms) { const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms); try { const r = await fetch(url, { signal: ac.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status + ' ' + url); return Buffer.from(await r.arrayBuffer()); } finally { clearTimeout(t); } }
/** The version on the website (0 when it can't be reached). */
async function remoteVersion() { try { const m = (await get(SITE + 'index.html?t=' + Date.now(), 6000)).toString('utf8').match(/\?v=(\d+)/); return m ? +m[1] : 0; } catch (e) { return 0; } }

/** Unpack a zip (Buffer) into dir: only the files keep(name) accepts; the first folder level (repo-main/) is dropped. */
function unzip(buf, dir, keep) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  const count = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16), n = 0;
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip'); const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('utf8'); p += 46 + nl + xl + cl;
    const rel = name.split('/').slice(1).join('/'); if (!rel || rel.endsWith('/') || !keep(rel) || rel.includes('..')) continue;
    const lnl = buf.readUInt16LE(off + 26), lxl = buf.readUInt16LE(off + 28), data = buf.slice(off + 30 + lnl + lxl, off + 30 + lnl + lxl + size);
    const out = method === 8 ? zlib.inflateRawSync(data) : method === 0 ? data : null; if (!out) continue;
    const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, out); n++;
  }
  return n;
}
/** Look for a newer editor; download and unpack it. → { v } when one is ready, { none } when this is the newest, { offline }. */
async function check(store, current, serving) {
  const v = await remoteVersion(); if (!v) return { offline: true }; if (v <= current) return { none: true, v };
  const dir = path.join(store, String(v)); if (fs.existsSync(path.join(dir, '.complete'))) return { v, dir };
  const buf = await get(ZIP, 120000); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const n = unzip(buf, dir, rel => KEEP.test(rel)); if (versionOf(dir) < v || n < 20) { fs.rmSync(dir, { recursive: true, force: true }); return { offline: true }; } // the zip wasn't the new version yet
  fs.writeFileSync(path.join(dir, '.complete'), String(v));
  try { for (const d of fs.readdirSync(store)) { const old = path.join(store, d); if (d !== String(v) && path.resolve(old) !== path.resolve(serving || '')) fs.rmSync(old, { recursive: true, force: true }); } } catch (e) { /* older ones stay */ } // not the one in use now
  return { v, dir };
}
module.exports = { versionOf, newest, check, remoteVersion, unzip };
