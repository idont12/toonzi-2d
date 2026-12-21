/* The play cache (like After Effects' RAM preview). A light animation plays live and smooth, at full quality.
   A heavy one (drawing a frame takes longer than the time a frame has) plays one picture per frame of the screen's
   frame rate: each frame is drawn once (at a lower sharpness if it has to, to keep time) and kept, so the next time
   round it shows at once. While nothing plays, the frames that were shown less sharp are drawn again at full quality,
   a few at a time, so the second play is sharp. Any change to the animation, the view (zoom, pan, size) or what is
   faded or hidden while editing starts the cache over. js/ui/stage.js asks it before drawing.
   SB.frameCache: { begin(info) → entry | null, store(idx, canvas, q), heavy, clear(), count(), has(idx) } */
'use strict';
(function (SB) {
  const S = SB.state, BUDGET = 450e6; // bytes of pictures kept (oldest go first)
  let ver = 0, key = '', heavy = false, frames = new Map(), bytes = 0, params = null, need = new Set(), fillT = 0, costEma = 0;
  const b0 = SB.bump; SB.bump = (...a) => { ver++; return b0(...a); }; // the document changed (scene.render counts SB.stamp itself, so this keeps its own count)
  ['commit', 'restore', 'screen'].forEach(ev => SB.on(ev, () => { ver++; }));
  function clear() { frames.clear(); bytes = 0; need.clear(); heavy = false; costEma = 0; clearTimeout(fillT); }
  const sizeOf = cv => cv.width * cv.height * 4;
  function put(idx, cv, q) {
    const old = frames.get(idx); if (old) { bytes -= sizeOf(old.cv); frames.delete(idx); }
    frames.set(idx, { cv, q }); bytes += sizeOf(cv);
    for (const [k, v] of frames) { if (bytes <= BUDGET) break; frames.delete(k); bytes -= sizeOf(v.cv); }
    if (q < 0.99) need.add(idx); else need.delete(idx);
  }
  const FC = SB.frameCache = {
    /** Before drawing the stage while it plays: info { W, H, sx, sy, sc, ropt }. Returns { idx, t, hit } where t is the time to
        draw (the frame's own time when the animation is heavy) and hit a kept picture to show instead, or null. */
    begin(info) {
      const fps = S.project.fps || 24, k = [ver, S.scr, info.W, info.H, Math.round(info.sx), Math.round(info.sy), info.sc.toFixed(5), info.sel, S.ctx || '', !!SB.playerClear, fps].join('|');
      if (k !== key) { key = k; clear(); } params = info;
      if (!heavy) return { idx: -1, t: S.time, hit: null };
      const idx = Math.floor(S.time * fps + 1e-6), e = frames.get(idx);
      if (e) { frames.delete(idx); frames.set(idx, e); } // recently used
      return { idx, t: idx / fps, hit: e || null };
    },
    /** How long drawing one frame took (ms, at the quality q it was drawn): heavy when it doesn't fit in a frame's time. */
    cost(ms, q) { const full = ms / Math.max(0.1, q * q); costEma = costEma ? costEma * 0.7 + full * 0.3 : full; if (!heavy && S.playing && costEma > 1000 / (S.project.fps || 24) * 0.8) heavy = true; },
    store(idx, cv, q) { if (idx < 0) return; const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; c.getContext('2d').drawImage(cv, 0, 0); put(idx, c, q); },
    get heavy() { return heavy; },
    has: idx => frames.has(idx) && frames.get(idx).q >= 0.99,
    count: () => frames.size,
    clear,
    /** When playing stops: draw the frames that were shown less sharp again, at full quality, a few at a time. */
    fill() {
      clearTimeout(fillT); if (!heavy || !need.size || !params || S.playing || S.exporting) return; const k0 = key;
      const step = () => {
        if (S.playing || S.exporting || key !== k0 || !need.size) return;
        const idx = need.values().next().value, p = params, cv = document.createElement('canvas'); cv.width = p.W; cv.height = p.H; const c = cv.getContext('2d');
        c.save(); c.beginPath(); c.rect(p.sx, p.sy, p.rw, p.rh); c.clip(); try { SB.scene.render(c, idx / (S.project.fps || 24), p.sc, Object.assign({}, p.ropt, { origin: [p.sx, p.sy], T: undefined })); } catch (er) { need.delete(idx); }
        c.restore(); if (key === k0) put(idx, cv, 1); SB.emit('framecache'); fillT = setTimeout(step, 30);
      };
      fillT = setTimeout(step, 250);
    },
  };
  SB.on('play', () => { if (!S.playing) FC.fill(); else if (SB.view && !heavy) SB.view.q = 1; }); // a light animation starts sharp
})(window.SB);
