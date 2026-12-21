/* Image brushes (your own textures) and animated lines.
   A picture for a brush is kept by id in S.brushTex (this device's brush library) and copied into S.doc.brushTex
   (the project) as soon as a line uses it, so the drawing keeps its look anywhere: { src (data URL), w, h, name }.
   A line drawn with it has tx: 'img' and bs: { img (id), im (mode), isp (spacing), isc (scatter), irot (turn), isz (size change), ikeep (own colors) }.
     'stamp'    copies of the picture along the line (Illustrator's scatter brush)
     'stretch'  one picture bent along the whole line (an art brush)
     'pattern'  the picture repeats along the line, bending with it (a pattern brush)
     'grain'    the picture fills the line like a paper texture
     'parts'    a start picture (bs.ips), one that repeats (bs.img) and an end picture (bs.ipe), like Illustrator's pattern brush:
                the repeats are sized so a whole number of them fits between the start and the end
   Copies ('stamp') can sit on the line or beside it: bs.iside 'center' | 'alt' (left and right in turn, like leaves on a
   vine) | 'both' | 'left' | 'right', bs.iang (degrees from the line), bs.stem (a stem along the line, × the width),
   bs.ivar (each copy a little lighter or darker). Color: the line's color (flat), bs.ishade (the line's color with the
   picture's light and dark kept: draw shaded pictures in grays) or bs.ikeep (the picture's own colors).
   Animated lines: bs.an = { k, sp (speed), a (amount) } with k:
     'boil' (the line redraws by hand a few times a second), 'march' (dashes run along it),
     'pulse' (a wave of thickness travels along it), 'flow' (its texture slides along it). */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, G = SB.paths;
  const imgs = new Map(), tints = new Map();
  const texOf = id => (S.doc && S.doc.brushTex && S.doc.brushTex[id]) || (S.brushTex && S.brushTex[id]) || (id && id.startsWith('b:') ? builtIn()[id] : null) || null;
  /** The decoded picture for id, or null while it loads (the stage redraws when it is ready). */
  function image(id) {
    const t = texOf(id); if (!t) return null; let e = imgs.get(id);
    if (!e || e.src !== t.src) { const img = new Image(); e = { img, ok: false, src: t.src }; imgs.set(id, e); img.onload = () => { e.ok = true; tints.clear(); SB.stamp++; if (SB.dirty) SB.dirty(); if (SB.invalidate) SB.invalidate('frames', 'ctxbar'); }; img.src = t.src; }
    return e.ok ? e.img : null;
  }
  /** The picture recolored with the line's color (its shape and soft edges stay; its own colors go). */
  function tint(id, img, col) {
    const key = id + col; let cv = tints.get(key); if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height; const x = cv.getContext('2d');
    x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, cv.width, cv.height);
    if (tints.size > 120) tints.clear(); tints.set(key, cv); return cv;
  }
  /** The picture in the line's color with its light and dark kept (white parts take the color, gray parts darker). */
  function shadeTint(id, img, col) {
    const key = id + col + '|s'; let cv = tints.get(key); if (cv) return cv;
    cv = document.createElement('canvas'); cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height; const x = cv.getContext('2d');
    x.drawImage(img, 0, 0); x.globalCompositeOperation = 'multiply'; x.fillStyle = col; x.fillRect(0, 0, cv.width, cv.height); x.globalCompositeOperation = 'destination-in'; x.drawImage(img, 0, 0);
    if (tints.size > 120) tints.clear(); tints.set(key, cv); return cv;
  }
  /** A line's picture id in the color it is drawn with (flat, shaded, or its own). */
  const colored = (bs, id, img0, col) => bs.ikeep ? img0 : bs.ishade ? shadeTint(id, img0, col) : tint(id, img0, col);
  /** Copy a brush picture into the project (lines that use it keep it). */
  function keep(id) { const t = (S.brushTex && S.brushTex[id]) || (id && id.startsWith('b:') ? builtIn()[id] : null); if (!t) return; S.doc.brushTex = S.doc.brushTex || {}; if (!S.doc.brushTex[id]) S.doc.brushTex[id] = Object.assign({}, t); }
  /** A file (image) → a texture id in this device's library. The picture is scaled down to at most 256 px. */
  function fromFile(file) {
    return new Promise((res, rej) => {
      const r = new FileReader(); r.onerror = rej;
      r.onload = () => { const img = new Image(); img.onerror = () => rej(new Error('That file is not a picture.')); img.onload = () => {
        const k = Math.min(1, 256 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k)), cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0, w, h);
        let src = cv.toDataURL('image/webp', 0.92); if (!src.startsWith('data:image/webp')) src = cv.toDataURL('image/png');
        const id = 'tx' + U.uid(); S.brushTex = Object.assign({}, S.brushTex, { [id]: { src, w, h, name: (file.name || 'Texture').replace(/\.[a-z0-9]+$/i, '') } }); res(id); }; img.src = r.result; };
      r.readAsDataURL(file);
    });
  }
  /** Made-up pictures to start from (no file needed): a dot, a star, a leaf, a bristle streak, a rope link. */
  function builtins() {
    const make = (name, w, h, paint) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.strokeStyle = '#000'; paint(x, w, h); return { name, src: cv.toDataURL('image/png'), w, h }; };
    return {
      'b:dot': make('Soft dot', 64, 64, (x, w) => { const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.6, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, w); }),
      'b:star': make('Star', 64, 64, x => { x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 30, a = -Math.PI / 2 + i * Math.PI / 5; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.closePath(); x.fill(); }),
      'b:leaf': make('Leaf', 96, 48, x => { x.beginPath(); x.moveTo(4, 24); x.quadraticCurveTo(48, -8, 92, 24); x.quadraticCurveTo(48, 56, 4, 24); x.fill(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = 2; x.beginPath(); x.moveTo(8, 24); x.lineTo(88, 24); x.stroke(); }),
      'b:bristle': make('Bristles', 256, 48, (x, w, h) => { for (let i = 0; i < 16; i++) { const y = 4 + (h - 8) * i / 15, a = 0.35 + 0.65 * ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1; x.globalAlpha = a; x.lineWidth = 2.6 + (i % 3) * 1.1; x.lineCap = 'round'; x.beginPath(); x.moveTo(6 + (i * 7) % 18, y); x.bezierCurveTo(w * 0.3, y + Math.sin(i) * 3, w * 0.7, y - Math.cos(i) * 3, w - 6 - (i * 11) % 24, y); x.stroke(); } }),
      'b:pencil': make('Pencil grain', 96, 96, (x, w) => grainInto(x, w, 'pencil')), 'b:chalk': make('Chalk grain', 96, 96, (x, w) => grainInto(x, w, 'chalk')),
      // shaded (gray) pictures: use them with "keep shading"
      'b:rope2': make('Rope (shaded)', 48, 32, (x, w, h) => { x.fillStyle = '#d8d8d8'; x.fillRect(0, 2, w, h - 4);
        for (const o of [-24, 0, 24, 48]) { const g = x.createLinearGradient(o, h, o + 24, 0); g.addColorStop(0, '#5c5c5c'); g.addColorStop(0.45, '#ffffff'); g.addColorStop(1, '#6a6a6a'); x.fillStyle = g; x.beginPath(); x.moveTo(o - 4, h - 2); x.bezierCurveTo(o + 4, h - 6, o + 16, 8, o + 22, 2); x.lineTo(o + 30, 2); x.bezierCurveTo(o + 24, 8, o + 12, h - 6, o + 4, h - 2); x.closePath(); x.fill(); }
        x.strokeStyle = '#3a3a3a'; x.lineWidth = 1.6; for (const o of [-24, 0, 24, 48]) { x.beginPath(); x.moveTo(o + 4, h - 2); x.bezierCurveTo(o + 12, h - 6, o + 24, 8, o + 30, 2); x.stroke(); } x.globalCompositeOperation = 'destination-in'; x.fillStyle = '#000'; x.fillRect(0, 2, w, h - 4); }),
      // start, middle and end of an arrow (the "Start, repeat, end" way of using pictures)
      'b:tail': make('Arrow tail', 48, 48, x => { x.beginPath(); x.moveTo(0, 6); x.lineTo(20, 6); x.lineTo(48, 18); x.lineTo(48, 30); x.lineTo(20, 42); x.lineTo(0, 42); x.lineTo(14, 24); x.closePath(); x.fill(); }),
      'b:shaft': make('Arrow shaft', 48, 48, (x, w) => { x.fillRect(0, 18, w, 12); }),
      'b:head': make('Arrow head', 48, 48, x => { x.beginPath(); x.moveTo(0, 18); x.lineTo(8, 18); x.lineTo(8, 2); x.lineTo(46, 24); x.lineTo(8, 46); x.lineTo(8, 30); x.lineTo(0, 30); x.closePath(); x.fill(); }),
      'b:rope': make('Rope', 32, 32, x => { x.lineWidth = 13; x.beginPath(); x.moveTo(-8, 30); x.lineTo(24, -2); x.moveTo(8, 34); x.lineTo(40, 2); x.stroke(); x.globalCompositeOperation = 'destination-out'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(-4, 34); x.lineTo(30, 0); x.stroke(); }),
    };
  }
  /** The pencil and chalk grain (as in strokes.js) as a black picture, so they can be used like any other texture. */
  function grainInto(x, n, kind) {
    const id = x.createImageData(n, n);
    for (let i = 0; i < n * n; i++) { const px = i % n, py = (i / n) | 0, h1 = (U.hash(i * 0.731) + 1) / 2, h2 = (U.noise(px * 0.18 + py * 0.07, 3) + U.noise(py * 0.21, 9)) / 2; id.data[i * 4 + 3] = kind === 'pencil' ? (h1 > 0.3 ? 120 + h1 * 135 : 0) : (h2 + h1 * 0.6 > 0.15 ? 255 : 0); }
    x.putImageData(id, 0, 0);
  }
  let BUILT = null; const builtIn = () => BUILT || (BUILT = builtins());
  /** A canvas → a texture id in this device's library (scaled down to 256 px, trimmed to what is drawn). */
  function fromCanvas(src, name) {
    const sx = src.getContext('2d').getImageData(0, 0, src.width, src.height).data; let x0 = src.width, y0 = src.height, x1 = -1, y1 = -1;
    for (let y = 0; y < src.height; y++) for (let x = 0; x < src.width; x++) if (sx[(y * src.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null; const bw = x1 - x0 + 1, bh = y1 - y0 + 1, k = Math.min(1, 256 / Math.max(bw, bh)), w = Math.max(1, Math.round(bw * k)), h = Math.max(1, Math.round(bh * k)), cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(src, x0, y0, bw, bh, 0, 0, w, h);
    let data = cv.toDataURL('image/webp', 0.92); if (!data.startsWith('data:image/webp')) data = cv.toDataURL('image/png');
    const id = 'tx' + U.uid(); S.brushTex = Object.assign({}, S.brushTex, { [id]: { src: data, w, h, name: name || 'Picture' } }); return id;
  }
  /** A layer as it looks now (its frame on screen, without its position or effects) → a texture id. */
  function fromLayer(o) {
    const def = SB.types.get(o.type), lt = SB.tree.localTime(o), v = SB.scene.viewOf(o, lt), fi = o.frames && o.frames.length ? SB.frames.index(o, lt) : 0, fr = (o.frames && o.frames[fi]) || { strokes: [] };
    const b = SB.scene.bounds(v, lt, fi); if (!b || !isFinite(b.x0)) return null; const pad = 2, w = b.x1 - b.x0 + pad * 2, h = b.y1 - b.y0 + pad * 2, k = Math.min(4, 512 / Math.max(w, h));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k)); const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, (pad - b.x0) * k, (pad - b.y0) * k);
    const st = SB.fx.state(v, lt, SB.tracks.transform(o, lt), { noFx: true }); if (def.draw) def.draw.call(def, c, v, fr, st, {}); SB.strokes.draw(c, fr.strokes, {});
    return fromCanvas(cv, o.name);
  }

  // ---------- walking along a line
  function arcOf(p) { const n = p.length / 2, a = new Float64Array(n); for (let i = 1; i < n; i++) a[i] = a[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); return a; }
  /** Point and direction at distance d along p (a is its running length). j: a hint where to start looking. */
  function at(p, a, d, j = 0) {
    const n = a.length; if (j >= n - 1) j = 0; if (a[j] > d) j = 0; while (j < n - 2 && a[j + 1] < d) j++;
    const seg = a[j + 1] - a[j] || 1e-6, f = U.clamp((d - a[j]) / seg, 0, 1), x0 = p[j * 2], y0 = p[j * 2 + 1], x1 = p[j * 2 + 2], y1 = p[j * 2 + 3];
    return { x: x0 + (x1 - x0) * f, y: y0 + (y1 - y0) * f, ang: Math.atan2(y1 - y0, x1 - x0), j };
  }
  /** How thick the line is at u (0…1 along it): thin start and end, its width profile. */
  function widthK(s, u, wp) {
    const bs = s.bs || {}; let k = 1; if (bs.ts) k = Math.min(k, Math.pow(Math.min(1, u / bs.ts), 0.6)); if (bs.te) k = Math.min(k, Math.pow(Math.min(1, (1 - u) / bs.te), 0.6));
    return Math.max(0.04, wp ? k * G.prof(wp, u) : k);
  }
  const rnd = (i, seed) => { const v = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return v - Math.floor(v); };

  /** Draw a line p (flat x,y list) with its image brush. wp: width profile, T: time (for 'flow' and 'boil'). Returns false when the picture isn't there (yet). */
  function drawLine(c, s, col, p, wp, T = 0, anim) {
    const bs = s.bs || {}, img0 = image(bs.img); if (!img0 || p.length < 4) return false;
    const img = colored(bs, bs.img, img0, col), iw = img.width, ih = img.height, ar = iw / ih, a = arcOf(p), L = a[a.length - 1]; if (L < 0.5) return true;
    const mode = bs.im || 'stamp', size = s.s, base = c.getTransform(), an = anim !== undefined ? anim : bs.an, speed = an ? an.sp ?? 1 : 0, flow = an && an.k === 'flow' ? T * speed * size * 3 : 0, boilSeed = an && an.k === 'boil' ? Math.floor(T * 8 * (speed || 1)) : 0;
    const place = (x, y, ang) => c.setTransform(base.translate(x, y).rotate(ang * 180 / Math.PI));
    if (mode === 'grain') { // the picture as a repeating texture inside the line
      const pat = c.createPattern(img, 'repeat'); if (pat.setTransform) pat.setTransform(new DOMMatrix().translate(flow, 0).scale(size / ih * 1.5)); c.strokeStyle = c.fillStyle = pat;
      if (bs.ts || bs.te || wp) SB.strokes.taperFill(c, p, s, pat, wp); else { c.lineWidth = size; SB.strokes.pathOf(c, p); c.stroke(); }
      return true;
    }
    if (mode === 'stamp') { // copies along the line: on it, or beside it (one side, both, or left and right in turn), with a stem if asked
      const sp = Math.max(1, size * (bs.isp ?? 0.6)), seed = 3 + boilSeed * 17, side = bs.iside || 'center', ia = (bs.iang ?? 45) * Math.PI / 180, vr = U.clamp(bs.ivar || 0, 0, 0.6), hexCol = /^#[0-9a-f]{6}$/i.test(col); let j = 0, i = 0;
      if (bs.stem > 0) { const st = Object.assign({}, s, { s: Math.max(0.5, size * bs.stem) }); c.save(); c.strokeStyle = c.fillStyle = col; if (bs.ts || bs.te || wp) SB.strokes.taperFill(c, p, st, col, wp); else { c.lineWidth = st.s; c.lineCap = 'round'; c.lineJoin = 'round'; SB.strokes.pathOf(c, p); c.stroke(); } c.restore(); }
      const picOf = id => { if (!vr || bs.ikeep || !hexCol) return img; const v = Math.round((rnd(id, seed + 4) - 0.5) * 2 * 4) / 4 * vr; return v ? colored(bs, bs.img, img0, U.lerpColor(col, v > 0 ? '#ffffff' : '#000000', Math.abs(v))) : img; }; // a few shades, so the cache stays small
      for (let d = ((flow % sp) + sp) % sp + (flow ? 0 : sp * 0.15); d <= L; d += sp, i++) {
        const q = at(p, a, d, j); j = q.j; const k = widthK(s, d / L, wp), id = i - Math.floor(flow / sp); // each copy keeps its own size and turn while it flows
        const h = size * k * (1 + ((rnd(id, seed) - 0.5) * 2) * (bs.isz || 0)); if (h < 0.3) continue;
        const turn = (rnd(id, seed + 2) - 0.5) * 2 * Math.PI * (bs.irot || 0), pic = picOf(id), dir = bs.ifix ? 0 : q.ang;
        const sides = side === 'center' ? [0] : side === 'both' ? [-1, 1] : side === 'left' ? [-1] : side === 'right' ? [1] : [id % 2 ? 1 : -1];
        for (const sg of sides) {
          if (!sg) { const off = (rnd(id, seed + 1) - 0.5) * 2 * (bs.isc || 0) * size; place(q.x - Math.sin(q.ang) * off, q.y + Math.cos(q.ang) * off, dir + turn); c.drawImage(pic, -h * ar / 2, -h / 2, h * ar, h); }
          else { place(q.x, q.y, dir + sg * ia + turn); c.drawImage(pic, 0, -h / 2, h * ar, h); } // beside the line: the picture's left end sits on it (a leaf's stalk on the stem)
        }
      }
      if (side !== 'center' && bs.stem > 0 && L > sp) { const q = at(p, a, L, j), k = widthK(s, 1, wp), h = size * Math.max(0.4, k); place(q.x, q.y, (bs.ifix ? 0 : q.ang)); c.drawImage(img, 0, -h / 2, h * ar, h); } // one at the tip
      c.setTransform(base); return true;
    }
    // 'stretch' (one picture over the whole line), 'pattern' (it repeats) and 'parts' (a start, repeats, an end): the line is cut
    // into pieces, each showing a part of one picture (u0…u1 of its width), drawn in thin strips that bend with the line
    const segs = [], add = (pic, gid, raw, d0, d1, u0 = 0, u1 = 1) => { if (d1 - d0 > 0.05) segs.push({ pic, gid, raw, d0, d1, u0, u1, W: pic.width, H: pic.height }); };
    if (mode === 'parts') {
      const one = id => { if (!id) return null; const r = image(id); return r ? { id, raw: r, pic: colored(bs, id, r, col) } : false; }, S0 = one(bs.ips), E0 = one(bs.ipe); if (S0 === false || E0 === false) return false; // a picture still loading
      const lenOf = q => q ? size * q.pic.width / q.pic.height : 0; let ls = lenOf(S0), le = lenOf(E0); const fit = L * 0.9; if (ls + le > fit) { const k = fit / (ls + le); ls *= k; le *= k; }
      const mid = L - ls - le, lr = Math.max(2, size * ar * (bs.isp ?? 1)), n = Math.max(1, Math.round(mid / lr)), each = mid / n; // a whole number of repeats between the start and the end
      if (S0) add(S0.pic, S0.id, S0.raw, 0, ls); for (let k = 0; k < n; k++) add(img, bs.img, img0, ls + k * each, ls + (k + 1) * each); if (E0) add(E0.pic, E0.id, E0.raw, L - le, L);
    } else if (mode === 'stretch') add(img, bs.img, img0, 0, L);
    else { const tile = Math.max(2, size * ar * (bs.isp ?? 1)); for (let t0 = -(((flow % tile) + tile) % tile); t0 < L; t0 += tile) { const a0 = Math.max(0, t0), a1 = Math.min(L, t0 + tile); add(img, bs.img, img0, a0, a1, (a0 - t0) / tile, (a1 - t0) / tile); } }
    const step = Math.max(1.5, Math.min(8, size / 2, ...segs.map(g => (g.d1 - g.d0) / 6))); // short strips bend smoothly; not too many
    // Seams: strips that overlap would add up where the picture is see-through. So the picture's see-through-ness (a gray copy, white =
    // solid) is laid down strip by strip with 'lighten' (where two strips meet, the more solid one wins, nothing adds up), and the
    // colors on their own; then the gray becomes the line's see-through-ness. Very large lines skip this and just draw the strips.
    const sc = U.matScale(base) || 1, cw = c.canvas.width, chh = c.canvas.height; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) { const q = base.transformPoint(U.pt(p[i], p[i + 1])); x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const m = size * sc + 4; x0 = Math.max(0, Math.floor(x0 - m)); y0 = Math.max(0, Math.floor(y0 - m)); x1 = Math.min(cw, Math.ceil(x1 + m)); y1 = Math.min(chh, Math.ceil(y1 + m));
    const bw = x1 - x0, bh = y1 - y0; if (bw <= 0 || bh <= 0) return true;
    const fine = bw * bh <= 2.5e6, A = fine ? scratch(0, bw, bh) : null, B = fine && (bs.ikeep || bs.ishade) ? scratch(1, bw, bh) : null;
    const M = new DOMMatrix([1, 0, 0, 1, -x0, -y0]).multiply(base), pad = 1 / sc;
    if (A) { A.setTransform(1, 0, 0, 1, 0, 0); A.globalCompositeOperation = 'source-over'; A.fillStyle = '#000'; A.fillRect(0, 0, bw, bh); A.globalCompositeOperation = 'lighten'; }
    if (B) { B.setTransform(1, 0, 0, 1, 0, 0); B.clearRect(0, 0, bw, bh); }
    // each strip is a four-sided piece between two cuts across the line; a cut's direction is the line's direction there
    // (looked at a little before and after), so neighbours share their cut exactly: no wedges on the outside of a bend, no
    // overlaps on the inside. The piece is drawn as two triangles, each with the matching triangle of the picture.
    const e = Math.max(step, size * 0.35), cut = d => { const q = at(p, a, U.clamp(d, 0, L)), b0 = at(p, a, Math.max(0, d - e)), b1 = at(p, a, Math.min(L, d + e)); let ang = Math.atan2(b1.y - b0.y, b1.x - b0.x); if (!isFinite(ang) || (b1.x === b0.x && b1.y === b0.y)) ang = q.ang;
      const hh = size * widthK(s, U.clamp(d / L, 0, 1), wp) / 2, nx = -Math.sin(ang), ny = Math.cos(ang); return { tx: q.x - nx * hh, ty: q.y - ny * hh, bx: q.x + nx * hh, by: q.y + ny * hh, hh }; };
    const tri = (x, src, Mx, s0, s1, s2, d0, d1, d2, sx0, sw, iw, ih) => {
      const ex = [s1[0] - s0[0], s2[0] - s0[0]], ey = [s1[1] - s0[1], s2[1] - s0[1]], det = ex[0] * ey[1] - ex[1] * ey[0]; if (Math.abs(det) < 1e-9) return;
      const fx = [d1[0] - d0[0], d2[0] - d0[0]], fy = [d1[1] - d0[1], d2[1] - d0[1]], i00 = ey[1] / det, i01 = -ex[1] / det, i10 = -ey[0] / det, i11 = ex[0] / det;
      const m00 = fx[0] * i00 + fx[1] * i10, m01 = fx[0] * i01 + fx[1] * i11, m10 = fy[0] * i00 + fy[1] * i10, m11 = fy[0] * i01 + fy[1] * i11;
      const M2 = new DOMMatrix([m00, m10, m01, m11, d0[0] - (m00 * s0[0] + m01 * s0[1]), d0[1] - (m10 * s0[0] + m11 * s0[1])]);
      // a hair bigger on every side (each edge moved out by 1.5 px, corners where the moved edges meet): neighbours overlap, so
      // the soft edges of the cuts don't leave light seams
      const T3 = [d0, d1, d2], ar2 = (d1[0] - d0[0]) * (d2[1] - d0[1]) - (d1[1] - d0[1]) * (d2[0] - d0[0]), sg = ar2 > 0 ? 1 : -1, o = pad * 1.5;
      const nrm = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l * sg, -dx / l * sg]; }; // outward
      const N3 = [nrm(d0, d1), nrm(d1, d2), nrm(d2, d0)], grow = k => { const na = N3[(k + 2) % 3], nb = N3[k], dot = na[0] * nb[0] + na[1] * nb[1], m = Math.min(4, 1 / Math.max(0.25, (1 + dot) / 2)); return [T3[k][0] + (na[0] + nb[0]) / 2 * o * m, T3[k][1] + (na[1] + nb[1]) / 2 * o * m]; };
      const g0 = grow(0), g1 = grow(1), g2 = grow(2);
      x.save(); x.setTransform(Mx); x.beginPath(); x.moveTo(g0[0], g0[1]); x.lineTo(g1[0], g1[1]); x.lineTo(g2[0], g2[1]); x.closePath(); x.clip();
      x.setTransform(Mx.multiply(M2)); const a0 = Math.max(0, sx0 - 1), a1 = Math.min(iw, sx0 + sw + 1); x.drawImage(src, a0, 0, Math.max(0.5, a1 - a0), ih, a0, 0, Math.max(0.5, a1 - a0), ih); x.restore();
    };
    for (const g of segs) {
      const gray = A ? grayOf(g.gid, g.raw) : null; let prevCut = cut(g.d0);
      for (let d = g.d0; d < g.d1 - 1e-6; ) {
        const len = Math.min(step, g.d1 - d), c1 = cut(d + len), c0 = prevCut, f0 = (d - g.d0) / (g.d1 - g.d0), f1 = (d + len - g.d0) / (g.d1 - g.d0);
        const sx = (g.u0 + (g.u1 - g.u0) * f0) * g.W, sw = Math.max(0.5, Math.min(g.W - sx, (g.u1 - g.u0) * (f1 - f0) * g.W));
        if (Math.max(c0.hh, c1.hh) > 0.1) {
          const put = (x, src, Mx) => { tri(x, src, Mx, [sx, 0], [sx + sw, 0], [sx, g.H], [c0.tx, c0.ty], [c1.tx, c1.ty], [c0.bx, c0.by], sx, sw, g.W, g.H); tri(x, src, Mx, [sx + sw, 0], [sx + sw, g.H], [sx, g.H], [c1.tx, c1.ty], [c1.bx, c1.by], [c0.bx, c0.by], sx, sw, g.W, g.H); };
          if (A) { put(A, gray, M); if (B) put(B, g.pic, M); } else { put(c, g.pic, base); }
        }
        prevCut = c1; d += len;
      }
    }
    if (!A) { c.setTransform(base); return true; }
    const ga = A.getImageData(0, 0, bw, bh), g = ga.data, out = B ? B.getImageData(0, 0, bw, bh) : ga, o = out.data, [r, gg, bb] = B ? [0, 0, 0] : U.hexRgb(/^#/.test(col) ? col : '#000000');
    for (let i = 0; i < g.length; i += 4) { const al = g[i]; if (B) o[i + 3] = al; else { o[i] = r; o[i + 1] = gg; o[i + 2] = bb; o[i + 3] = al; } }
    const C = scratch(2, bw, bh); C.setTransform(1, 0, 0, 1, 0, 0); C.clearRect(0, 0, bw, bh); C.putImageData(out, 0, 0);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(C.canvas, 0, 0, bw, bh, x0, y0, bw, bh); c.restore(); return true;
  }
  /** The picture's see-through-ness as gray on black (white: solid). */
  function grayOf(id, img) { const key = id + '|gray'; let cv = tints.get(key); if (cv) return cv; cv = document.createElement('canvas'); cv.width = img.naturalWidth || img.width; cv.height = img.naturalHeight || img.height; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(tint(id, img, '#ffffff'), 0, 0); tints.set(key, cv); return cv; }
  const SCR = []; const scratch = (i, w, h) => { let x = SCR[i]; if (!x) x = SCR[i] = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); if (x.canvas.width < w || x.canvas.height < h) { x.canvas.width = Math.max(w, x.canvas.width); x.canvas.height = Math.max(h, x.canvas.height); } return x; };
  /** A pulse: a wave of thickness running along the line (combined with its own width profile). */
  function pulse(wp, an, T) { const n = 48, out = new Array(n), A = U.clamp(an.a ?? 0.5, 0, 1) * 0.7; for (let i = 0; i < n; i++) { const u = i / (n - 1); out[i] = Math.max(0.05, (wp ? G.prof(wp, u) : 1) * (1 + A * Math.sin(Math.PI * 2 * (u * 2.5 - T * (an.sp ?? 1))))); } return out; }
  /** The line moved by an animation: 'boil' redraws it by hand a few times a second. */
  function animate(p, s, T, anim) { const an = anim !== undefined ? anim : s.bs && s.bs.an; if (!an || an.k !== 'boil') return p; return G.jitter(p, { amp: Math.max(0.6, s.s * 0.3 * (an.a ?? 0.5) + 0.4), step: Math.floor(T * 8 * (an.sp ?? 1)), seed: 5 }); }
  /** Dashes running along a line ('march'). */
  function march(c, s, T, anim) { const an = anim !== undefined ? anim : s.bs && s.bs.an; if (!an || an.k !== 'march') return false; const a = 0.4 + (an.a ?? 0.5); c.setLineDash([s.s * 2 * a, s.s * 1.6 * a]); c.lineDashOffset = -T * (an.sp ?? 1) * s.s * 8; return true; }

  // ---------- brushes drawn along the line (not from a picture): 'dry' (bristles), 'rope', 'vine' (leaves)
  /** Points along p every few pixels: where, which way (unit direction, smoothed), how far along (0…1), how wide. */
  function walkLine(s, p, wp, gap) {
    const a = arcOf(p), L = a[a.length - 1], out = []; if (L < 0.5) return { pts: out, L };
    const n = Math.max(2, Math.ceil(L / gap)), e = Math.max(gap, s.s * 0.3); let j = 0;
    for (let i = 0; i <= n; i++) { const d = L * i / n, q = at(p, a, d, j); j = q.j; const b0 = at(p, a, Math.max(0, d - e)), b1 = at(p, a, Math.min(L, d + e)); let dx = b1.x - b0.x, dy = b1.y - b0.y, l = Math.hypot(dx, dy); if (l < 1e-6) { dx = Math.cos(q.ang); dy = Math.sin(q.ang); l = 1; }
      const ct = s.cut, uo = ct ? ct.u0 + (ct.u1 - ct.u0) * d / L : d / L; // a cut piece: where it sat along the line it came from
      out.push({ x: q.x, y: q.y, dx: dx / l, dy: dy / l, u: d / L, d, uc: uo, dc: ct ? uo * ct.L : d, w: s.s * widthK(s, d / L, wp) }); } // uc, dc: along the first line (dry bristles carry on)
    return { pts: out, L };
  }
  const shade = (c, col, a) => { c.strokeStyle = c.fillStyle = a > 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${-a})`; };
  /** Dry brush: separate bristles side by side; each runs dry here and there, more towards the end and at the edges. */
  function dry(c, s, col, W) {
    const bs = s.bs || {}, N = bs.bc ? U.clamp(Math.round(bs.bc), 3, 48) : U.clamp(Math.round(s.s / 1.6), 10, 30), dryK = (bs.dry ?? 0.6) / 0.6, wash = bs.wash ?? 0.22, seed = (s.cut ? s.cut.pl : s.pts ? s.pts.length : 3) % 97, ga = c.globalAlpha, P = W.pts; // bs.bc: bristles, bs.dry: how dry, bs.wash: the paint under them
    // a thin wash of paint under the bristles, then the bristles: long streaks that break up as the brush runs dry
    c.fillStyle = col; c.globalAlpha = ga * wash; c.beginPath(); P.forEach((q, i) => { const x = q.x - q.dy * q.w * 0.45, y = q.y + q.dx * q.w * 0.45; i ? c.lineTo(x, y) : c.moveTo(x, y); }); for (let i = P.length - 1; i >= 0; i--) { const q = P[i]; c.lineTo(q.x + q.dy * q.w * 0.45, q.y - q.dx * q.w * 0.45); } c.closePath(); c.fill();
    c.strokeStyle = col; c.lineCap = 'butt'; c.lineJoin = 'round';
    for (let i = 0; i < N; i++) {
      const o = (i / (N - 1) * 2 - 1) * 0.94 + (rnd(i, seed) - 0.5) * 0.06, bw = s.s / N * (1.6 + rnd(i, seed + 1) * 0.8), al = 0.7 + rnd(i, seed + 2) * 0.3, edge = Math.abs(o);
      c.globalAlpha = ga * al; c.beginPath(); let pen = false, wSum = 0, cnt = 0;
      for (const q of P) {
        const wet = U.noise(q.dc / Math.max(6, s.s * 2.4) + i * 5.1, seed + i) * 0.5 + 0.5, thr = (-0.05 + Math.pow(q.uc, 1.8) * 0.62 + edge * edge * 0.32) * dryK - (1 - Math.min(1, dryK)) * 0.3; // dries out towards the end and at the edges
        const off = o * q.w / 2, x = q.x - q.dy * off, y = q.y + q.dx * off;
        if (wet > thr && q.w > 0.4) { pen ? c.lineTo(x, y) : c.moveTo(x, y); pen = true; wSum += q.w; cnt++; } else pen = false;
      }
      if (cnt) { c.lineWidth = Math.max(0.4, bw * (wSum / cnt) / s.s); c.stroke(); }
    }
  }
  /** Rope: a band with twisted strands across it, each with a shadow and a shine. */
  function rope(c, s, col, W) {
    const P = W.pts; if (P.length < 2) return;
    const band = (k, sgn) => P.map(q => [q.x - q.dy * q.w / 2 * k * sgn, q.y + q.dx * q.w / 2 * k * sgn]);
    const top = band(1, 1), bot = band(1, -1); c.fillStyle = col; c.beginPath(); top.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); for (let i = bot.length - 1; i >= 0; i--) c.lineTo(bot[i][0], bot[i][1]); c.closePath(); c.fill();
    c.lineCap = 'round'; const sp = Math.max(3, s.s * 0.7); let next = sp * 0.5, k = 0;
    const atD = d => { let i = 0; while (i < P.length - 2 && P[i + 1].d < d) i++; const A = P[i], B = P[i + 1] || A, f = U.clamp((d - A.d) / Math.max(1e-6, B.d - A.d), 0, 1); return { x: A.x + (B.x - A.x) * f, y: A.y + (B.y - A.y) * f, dx: A.dx, dy: A.dy, w: A.w + (B.w - A.w) * f }; };
    for (; next < W.L; next += sp, k++) {
      const a = atD(next - sp * 0.45), b = atD(next + sp * 0.45), m = atD(next), h = m.w / 2 * 0.96; if (h < 0.5) continue;
      const x0 = a.x - a.dy * h, y0 = a.y + a.dx * h, x1 = b.x + b.dy * h, y1 = b.y - b.dx * h, cx = m.x + m.dx * sp * 0.12, cy = m.y + m.dy * sp * 0.12;
      shade(c, col, -0.42); c.lineWidth = Math.max(0.6, m.w * 0.14); c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(cx, cy, x1, y1); c.stroke(); // the groove between two strands
      shade(c, col, 0.32); c.lineWidth = Math.max(0.4, m.w * 0.08); const o = sp * 0.28; c.beginPath(); c.moveTo(x0 + m.dx * o, y0 + m.dy * o); c.quadraticCurveTo(cx + m.dx * o, cy + m.dy * o, x1 + m.dx * o * 0.4, y1 + m.dy * o * 0.4); c.stroke(); // its shine
    }
    shade(c, col, -0.3); c.lineWidth = Math.max(0.5, s.s * 0.06); for (const B of [top, bot]) { c.beginPath(); B.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.stroke(); } // its edges
  }
  /** A vine: a stem, with leaves on both sides in turn (each with a vein); a leaf at the tip. */
  function vine(c, s, col, W) {
    const P = W.pts; if (P.length < 2) return; const seed = (s.pts ? s.pts.length : 5) % 89;
    c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = col; c.lineWidth = Math.max(0.6, s.s * 0.14); c.beginPath(); P.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.stroke(); shade(c, col, -0.25); c.stroke();
    const leaf = (q, ang, len, i) => { if (len < 1) return; const wd = len * 0.42, ca = Math.cos(ang), sa = Math.sin(ang), T = (x, y) => [q.x + x * ca - y * sa, q.y + x * sa + y * ca];
      const p0 = T(0, 0), p1 = T(len, 0), c1 = T(len * 0.45, -wd), c2 = T(len * 0.45, wd);
      c.fillStyle = col; c.beginPath(); c.moveTo(p0[0], p0[1]); c.quadraticCurveTo(c1[0], c1[1], p1[0], p1[1]); c.quadraticCurveTo(c2[0], c2[1], p0[0], p0[1]); c.fill();
      const v = (rnd(i, seed + 3) - 0.5) * 0.36; if (Math.abs(v) > 0.02) { shade(c, col, v); c.fill(); } // each leaf a little lighter or darker
      shade(c, col, -0.35); c.lineWidth = Math.max(0.4, wd * 0.14); c.beginPath(); c.moveTo(p0[0], p0[1]); const m = T(len * 0.8, 0); c.lineTo(m[0], m[1]); c.stroke(); };
    const sp = Math.max(3, s.s * 0.85); let i = 0;
    for (let d = sp * 0.6; d < W.L - sp * 0.3; d += sp * (0.85 + rnd(i, seed) * 0.3), i++) {
      let k = 0; while (k < P.length - 2 && P[k + 1].d < d) k++; const q = P[k], dir = Math.atan2(q.dy, q.dx), side = i % 2 ? 1 : -1;
      leaf(q, dir + side * (0.8 + (rnd(i, seed + 1) - 0.5) * 0.35), q.w * (0.95 + rnd(i, seed + 2) * 0.35), i);
    }
    const e = P[P.length - 1]; leaf(e, Math.atan2(e.dy, e.dx), Math.max(s.s * 0.6, e.w * 0.9), i + 1);
  }
  const PROCS = { dry, rope, vine };
  /** Draw line p with a drawn brush (s.tx 'dry', 'rope' or 'vine'). Returns true. */
  function drawProc(c, s, col, p, wp) {
    const f = PROCS[s.tx]; if (!f || !p || p.length < 4) return true; const W = walkLine(s, p, wp, Math.max(1, Math.min(4, s.s * 0.25))); if (W.L < 0.5) return true;
    c.save(); f(c, s, col, W); c.restore(); return true;
  }

  SB.brushTex = { image, tint, keep, fromFile, fromCanvas, fromLayer, builtIn, texOf, drawLine, drawProc, pulse, animate, march, widthK,
    MODES: [['stamp', 'Copies along the line', 'Copies of the picture along the line (spacing, scatter, turn)'], ['stretch', 'Stretched along the line', 'One picture bent along the whole line'], ['pattern', 'Repeats along the line', 'The picture repeats along the line and bends with it'], ['grain', 'Texture inside the line', 'The picture fills the line like paper grain'], ['parts', 'Start, repeat, end', 'A start picture, one that repeats to fill the line, and an end picture (like Illustrator’s pattern brush: an arrow, a chain with hooks)']],
    ANIMS: [['', 'Still'], ['boil', 'Boil', 'The line redraws itself by hand a few times a second'], ['march', 'Marching dashes', 'Dashes run along the line'], ['pulse', 'Pulse', 'A wave of thickness travels along the line'], ['flow', 'Flow', 'The texture slides along the line (picture and grain brushes)']] };
})(window.SB);
