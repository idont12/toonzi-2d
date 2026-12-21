/* The stage: canvas sizing, zoom and pan, pointer routing to tools,
   touch gestures (pinch zoom, two-finger pan, long-press menu) and file drop. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree;
  let wrap, stage, ctx, ovl, octx, doc;
  // The screen is a box (#stageDoc) that zooms and pans; the canvas (#stage) always covers just the
  // visible stage area at full resolution and draws the screen into it, so zoomed-in lines stay sharp.

  const V = SB.view = {
    q: 1, // stage resolution while things move (1 = full), see draw()
    init() {
      wrap = U.$('#stageWrap'); stage = U.$('#stage'); doc = U.$('#stageDoc'); ctx = stage.getContext('2d'); ovl = U.$('#ovl'); octx = ovl.getContext('2d');
      new ResizeObserver(() => V.fit()).observe(wrap);
      bindPointers(); bindWheel(); bindDrop();
    },
    ctx: () => ctx,
    /** CSS pixels per project pixel. */
    k: () => doc.getBoundingClientRect().width / S.project.w,
    /** Where the screen is on the page (CSS pixels). */
    rect: () => doc.getBoundingClientRect(),
    /** Fit the canvas into the stage area (respecting zoom and pan). */
    fit() {
      if (!wrap) return; const r = wrap.getBoundingClientRect(), p = S.project, pad = r.width < 500 ? 10 : 28, v = S.view;
      const s = Math.max(0.01, Math.min((r.width - pad * 2) / p.w, (r.height - pad * 2) / p.h));
      const cw = Math.max(20, Math.floor(p.w * s * v.z)), ch = Math.max(20, Math.floor(p.h * s * v.z));
      doc.style.width = cw + 'px'; doc.style.height = ch + 'px'; V.apply();
      const dpr = Math.min(2, window.devicePixelRatio || 1) * (S.playing ? S.playRes || 1 : 1), W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
      if (stage.width !== W || stage.height !== H) { stage.width = W; stage.height = H; }
      const zb = U.$('#zoomPct'); if (zb) zb.textContent = Math.round(v.z * 100) + '%';
      SB.dirty();
    },
    apply() { doc.style.transform = `translate(calc(-50% + ${S.view.px}px), calc(-50% + ${S.view.py}px))`; },
    reset() { S.view = { z: 1, px: 0, py: 0 }; V.fit(); },
    zoomAt(f, cx, cy) {
      const v = S.view, wr = wrap.getBoundingClientRect(), r = doc.getBoundingClientRect(), nz = U.clamp(v.z * f, 0.1, 12); if (nz === v.z) return;
      const u = (cx - r.left) / r.width, w = (cy - r.top) / r.height, k = nz / v.z, nW = r.width * k, nH = r.height * k;
      v.px = cx - u * nW - (wr.left + wr.width / 2 - nW / 2); v.py = cy - w * nH - (wr.top + wr.height / 2 - nH / 2); v.z = Math.abs(nz - 1) < 0.02 ? 1 : nz;
      V.fit();
    },
    zoomCenter(f) { const r = doc.getBoundingClientRect(); V.zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); },
    pan(dx, dy) { S.view.px += dx; S.view.py += dy; V.apply(); SB.dirty(); },
    /** Screen point → project coordinates. */
    toProj(e) { const r = doc.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * S.project.w, y: (e.clientY - r.top) / r.height * S.project.h }; },

    /** Draw the frame: scene into the canvas, then overlays (selection, paths, guides) around it. */
    draw() {
      const wr = wrap.getBoundingClientRect(), r = doc.getBoundingClientRect(), dpr = stage.width / (wr.width || 1), sc = r.width * dpr / S.project.w;
      const sx = (r.left - wr.left) * dpr, sy = (r.top - wr.top) * dpr;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, stage.width, stage.height);
      // while it plays or something is dragged, a slow frame lowers the stage's resolution (down to 35%) so the motion stays smooth;
      // once it stops, the next frame is sharp again. Exports always render at full size.
      const now = performance.now(), motion = S.playing || S.ixPlay || pointers.size > 0, gap = V._last ? now - V._last : 0; V._last = now;
      const q = motion && !(S.playing && S.playQ === 'every') ? V.q : 1, ropt = { preview: true, noFx: SB.tool.noFxSet(), showSel: SB.tool.showSelSet(), noBg: !!SB.playerClear, fadeOut: S.ctx && !SB.player ? tree.find(S.ctx) : null }; // inside a symbol: what is outside it shows faded
      // a heavy animation plays one kept picture per frame (js/render/framecache.js): drawn once, shown at once the next time round
      const FC = SB.frameCache, ids = s => s ? [...s].map(x => x && x.id || x).join(',') : '', F = FC && S.playing && !S.ixPlay && !S.recording && pointers.size === 0 ? FC.begin({ W: stage.width, H: stage.height, sx, sy, sc, rw: r.width * dpr, rh: r.height * dpr, ropt: Object.assign({}, ropt), sel: ids(ropt.noFx) + '/' + ids(ropt.showSel) }) : null;
      const tD = F ? F.t : S.time, t0 = performance.now();
      if (F && F.hit) { ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(F.hit.cv, 0, 0, F.hit.cv.width, F.hit.cv.height, 0, 0, stage.width, stage.height); ctx.restore(); }
      else if (q < 0.99) {
        const lw = Math.max(1, Math.round(stage.width * q)), lh = Math.max(1, Math.round(stage.height * q)), lo = V._lo || (V._lo = document.createElement('canvas'));
        if (lo.width !== lw || lo.height !== lh) { lo.width = lw; lo.height = lh; } const lc = lo.getContext('2d');
        lc.setTransform(1, 0, 0, 1, 0, 0); lc.clearRect(0, 0, lw, lh); lc.save(); lc.beginPath(); lc.rect(sx * q, sy * q, r.width * dpr * q, r.height * dpr * q); lc.clip();
        SB.scene.render(lc, tD, sc * q, Object.assign(ropt, { origin: [sx * q, sy * q] })); lc.restore();
        ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(lo, 0, 0, lw, lh, 0, 0, stage.width, stage.height); ctx.restore();
        if (F) { FC.cost(performance.now() - t0, q); if (F.idx >= 0) FC.store(F.idx, lo, q); }
      } else {
        ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, r.width * dpr, r.height * dpr); ctx.clip();
        SB.scene.render(ctx, tD, sc, Object.assign(ropt, { origin: [sx, sy] }));
        ctx.restore();
        if (F) { FC.cost(performance.now() - t0, 1); if (F.idx >= 0) FC.store(F.idx, stage, 1); }
      }
      if (S.ixPlay && SB.ix && SB.ix.drawCtrls) { ctx.save(); ctx.beginPath(); ctx.rect(sx, sy, r.width * dpr, r.height * dpr); ctx.clip(); ctx.setTransform(sc, 0, 0, sc, sx, sy); SB.ix.drawCtrls(ctx); ctx.restore(); } // controllers the viewer can drag
      if (motion && !(F && F.hit)) {
        // lower the sharpness only when a frame doesn't fit in its time: the screen's frame rate while it plays (a heavy animation draws
        // each of its frames once), about 60 a second while you drag
        const fb = S.playing ? 1000 / Math.min(60, S.project.fps || 24) : 16.7, heavyPlay = F && FC.heavy;
        const cost = Math.max(performance.now() - now, S.playing && !heavyPlay && gap > 0 && gap < 1000 ? gap - Math.max(16.7, fb) : 0); // drawing time, or (playing) how late the frame came
        V.q = cost > fb * 0.85 ? Math.max(0.35, V.q * Math.max(0.6, Math.sqrt(fb * 0.65 / cost))) : cost < fb * 0.4 ? Math.min(1, V.q * 1.06) : V.q; // pixels cost ~ q²
        clearTimeout(V._sharpT); if (q < 0.99) V._sharpT = setTimeout(() => SB.dirty(), 180); // sharp again when it stops
      }
      const W = Math.round(wr.width * dpr), H = Math.round(wr.height * dpr); if (ovl.width !== W || ovl.height !== H) { ovl.width = W; ovl.height = H; }
      octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, W, H);
      // o: project → overlay device pixels. Overlays draw in device pixels with an identity transform.
      const ox = (r.left - wr.left) * dpr, oy = (r.top - wr.top) * dpr, k = sc;
      const O = { c: octx, dpr, sc, ox, oy, P: (x, y) => [ox + x * k, oy + y * k], M: m => new DOMMatrix([1, 0, 0, 1, ox, oy]).multiply(U.scaleM(k)).multiply(m || new DOMMatrix()) };
      SB.overlays.draw(O);
    },
  };

  // ---------- pointers
  const pointers = new Map(); let gesture = null, routed = false, longT = 0, downInfo = null, lastMenu = 0;
  const PAINT = ['pixel', 'brush', 'fillbrush', 'eraser', 'pen', 'smooth', 'width', 'pull']; // tools whose small moves are strokes
  function bindPointers() {
    wrap.addEventListener('pointerdown', e => {
      if (S.exporting || e.target.closest('.zoombadge,.ctxbar,.empty,.txed,.pop,.menu,.edit-bar,.tmpl-pill,.tui-tools,.tui-coach,.tui-unhide,.tui-cleanbar,.warp-draw')) return;
      const TU = SB.tui; if (e.pointerType === 'pen' && TU) TU.sawPen();
      if (e.pointerType === 'touch' && [...pointers.values()].some(p => p.type === 'pen')) return; // the pen is drawing: a hand resting on the screen does nothing
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, type: e.pointerType });
      try { wrap.setPointerCapture(e.pointerId); } catch (err) {}
      if (pointers.size === 2 && [...pointers.values()].every(p => p.type === 'touch')) { // second finger: start pinch, cancel the one-finger action
        clearTimeout(longT); if (routed) { SB.tool.cancel(); routed = false; }
        const [a, b] = [...pointers.values()]; gesture = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, t0: performance.now(), moved: 0, fingers: 2, z: 1 };
        // hold two fingers still: keep undoing (like Procreate) until they lift
        const g0 = gesture; g0.holdT = setTimeout(() => { if (gesture !== g0 || pointers.size !== 2 || g0.moved > 14) return; g0.held = true; const go = () => { if (SB.canUndo()) SB.undo(); }; go(); g0.rep = setInterval(go, 240); SB.toast('Undoing… lift your fingers to stop.'); }, 650);
        return;
      }
      if (gesture && !gesture.pan && pointers.size >= 3) { // three or four fingers: a tap counts from the last finger down (the pinch before it doesn't)
        const ps = [...pointers.values()]; gesture.fingers = Math.max(gesture.fingers || 2, pointers.size); gesture.y3 = null; clearTimeout(gesture.holdT); gesture.t0 = performance.now(); gesture.moved = 0; gesture.at3 = [ps.reduce((q, p) => q + p.x, 0) / ps.length, ps.reduce((q, p) => q + p.y, 0) / ps.length]; return; }
      if (pointers.size > 1) return;
      if (e.button === 1 || (e.button === 0 && (SB.keys.space || S.tool === 'hand'))) { e.preventDefault(); gesture = { pan: true, x: e.clientX, y: e.clientY }; wrap.classList.add('panning'); return; }
      if (e.button === 2) return;
      if (e.pointerType === 'touch' && TU && TU.fingerPans()) { gesture = { pan: true, x: e.clientX, y: e.clientY }; return; } // with a pen, a finger moves the stage
      if (SB.board && SB.board.down(e)) return;
      downInfo = { x: e.clientX, y: e.clientY, t: performance.now(), type: e.pointerType };
      if (e.pointerType === 'touch') { clearTimeout(longT); longT = setTimeout(() => { if (!downInfo) return; if (routed) { SB.tool.cancel(); routed = false; } lastMenu = performance.now(); SB.menu.rightClick(); SB.tool.contextMenu(e); downInfo = null; }, 550); }
      if (SB.board) SB.board.drawOn(e); routed = true; SB.tool.down(V.toProj(e), e);
    });
    wrap.addEventListener('pointermove', e => {
      const p = pointers.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; }
      if (downInfo && Math.hypot(e.clientX - downInfo.x, e.clientY - downInfo.y) > (downInfo.type === 'touch' ? (PAINT.includes(S.tool) ? 5 : 14) : 8)) { clearTimeout(longT); downInfo = null; } // painting a few squares or a short line is not a long press
      if (gesture) {
        if (gesture.pan) { V.pan(e.clientX - gesture.x, e.clientY - gesture.y); gesture.x = e.clientX; gesture.y = e.clientY; return; }
        if (pointers.size >= 3) { // three fingers: a swipe down opens cut, copy and paste
          const ps = [...pointers.values()], x = ps.reduce((q, p) => q + p.x, 0) / ps.length, y = ps.reduce((q, p) => q + p.y, 0) / ps.length;
          if (gesture.y3 == null) gesture.y3 = y; else { gesture.moved = Math.max(gesture.moved || 0, Math.abs(y - gesture.y3)); if (!gesture.swiped && y - gesture.y3 > 60) { gesture.swiped = true; if (SB.tui) SB.tui.clipMenu(Math.max(8, x - 90), y); } }
          return;
        }
        if (pointers.size >= 2) { const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2; gesture.moved = (gesture.moved || 0) + Math.abs(cx - gesture.cx) + Math.abs(cy - gesture.cy) + Math.abs(d - gesture.d); V.pan(cx - gesture.cx, cy - gesture.cy); if (gesture.d > 10) { V.zoomAt(d / gesture.d, cx, cy); gesture.z = (gesture.z || 1) * d / gesture.d; } gesture.d = d; gesture.cx = cx; gesture.cy = cy; }
        return;
      }
      const P = V.toProj(e); S.hover = P; if (routed) SB.tool.move(P, e); else SB.tool.hover(P, e);
      SB.dirty();
    });
    const up = e => {
      pointers.delete(e.pointerId); clearTimeout(longT); downInfo = null;
      if (gesture) {
        if (!pointers.size) {
          // a quick tap with two fingers undoes, with three redoes, with four: Big canvas (pinching or panning doesn't count)
          const g = gesture; gesture = null; wrap.classList.remove('panning'); clearTimeout(g.holdT); clearInterval(g.rep); const dt = performance.now() - (g.t0 || 0);
          if (g.held || g.swiped) return;
          if (!g.pan && g.t0 && dt < 350 && (g.moved || 0) < 14) { // four fingers: Big canvas (touch studio)
            if ((g.fingers || 2) >= 4) { if (SB.tui && SB.tui.on()) SB.tui.toggleClean(); }
            else if ((g.fingers || 2) >= 3) { if (SB.canRedo()) { SB.redo(); SB.toast('Redo (three-finger tap)'); } else SB.toast('Nothing to redo.'); } else if (SB.canUndo()) { SB.undo(); SB.toast('Undo (two-finger tap)'); }
          } else if (!g.pan && (g.fingers || 2) === 2 && dt < 450 && (g.z || 1) < 0.6) { V.reset(); SB.toast('Fit to the screen (quick pinch)'); }
        }
        return;
      }
      if (routed) { routed = false; SB.tool.up(V.toProj(e), e); }
    };
    wrap.addEventListener('pointerup', up); wrap.addEventListener('pointercancel', e => { pointers.delete(e.pointerId); if (routed) { routed = false; SB.tool.cancel(); } if (gesture) { clearTimeout(gesture.holdT); clearInterval(gesture.rep); } gesture = null; });
    wrap.addEventListener('pointerleave', e => { if (S.ixPlay) SB.ix.pointer('move', { x: -1e6, y: -1e6 }, e); if (e.pointerType === 'mouse' && !routed) { S.hover = null; SB.dirty(); } });
    wrap.addEventListener('dblclick', e => { if (!e.target.closest('.ctxbar,.zoombadge,.tui-tools,.tui-coach,.tui-unhide,.tui-cleanbar')) SB.tool.dbl(V.toProj(e), e); });
    wrap.addEventListener('contextmenu', e => {
      e.preventDefault(); if (e.target.closest('.ctxbar,.zoombadge,.tui-tools,.tui-coach,.tui-unhide,.tui-cleanbar,.warp-draw,.pop,.menu') || performance.now() - lastMenu < 800) return;
      clearTimeout(longT); downInfo = null; if (routed) { SB.tool.cancel(); routed = false; } lastMenu = performance.now(); SB.menu.rightClick(); SB.tool.contextMenu(e);
    });
    U.$('#zoomBadge').addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (!b) return; if (b.dataset.z === 'fit') V.reset(); else V.zoomCenter(b.dataset.z === 'in' ? 1.25 : 0.8); });
    syncSnap();
  }
  // ---------- snapping and alignment guides: one switch for layers and screens
  // the switch itself sits in the top bar next to Undo / Redo (js/ui/shell.js)
  function syncSnap() { SB.invalidate('top'); }
  SB.snapToggle = (v = !S.snap) => { S.snap = v; syncSnap(); SB.prefs.save(); SB.invalidate('ctxbar'); SB.toast(v ? 'Snapping and guides on.' : 'Snapping and guides off. Hold Alt to switch them for one drag.'); };
  function bindWheel() {
    wrap.addEventListener('wheel', e => {
      if (SB.player) return; // the exported page doesn't zoom
      if (S.exporting || e.target.closest('.ctxbar,.pop')) return; e.preventDefault();
      const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 50);
      if (e.ctrlKey || e.metaKey || mouseWheel) V.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY);
      else V.pan(-e.deltaX, -e.deltaY);
    }, { passive: false });
  }
  function bindDrop() {
    ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); wrap.classList.add('drop'); } }));
    ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { if (ev === 'dragleave' && e.relatedTarget) return; wrap.classList.remove('drop'); }));
    document.addEventListener('drop', async e => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); await SB.io.importFiles(e.dataTransfer.files); });
  }
})(window.SB);
