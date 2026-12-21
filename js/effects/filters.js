/* Filters: effects that work on the picture's pixels, to give simple 2D a finished look (Effects › Filters).
   Each one is an SB.effect in the Looks category (cat 'static', filter: true) whose apply() adds a step to r.px; a few
   also use the browser's own filters (r.filters). js/render/scene.js runs the steps on the layer's picture (or, on an
   adjustment layer, on everything under it) with SB.pxFilters.run(canvas, steps, sc) before it is drawn.
   Sizes are in stage pixels (sc: canvas pixels per stage pixel). Animated ones use the effect's clock (x.T, Speed).
   A step: { k: filter id, p: its settings, T, seed, sc }. */
'use strict';
(function (SB) {
  const U = SB.util;
  const hex = c => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); const n = m ? parseInt(m[1], 16) : 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const lumOf = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  /** A fast repeatable random number 0…1 for integer coordinates. */
  const hash = (x, y, s) => { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const smoothstep = (a, b, x) => { const t = U.clamp((x - a) / (b - a || 1e-6), 0, 1); return t * t * (3 - 2 * t); };

  // ---------- work canvases (reused; each step finishes before the next starts)
  const pool = {}; const cvs = (k, W, H) => { let c = pool[k]; if (!c) c = pool[k] = document.createElement('canvas'); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.imageSmoothingEnabled = true; return [c, x]; };

  // ---------- curves: points [[x, y], …] from 0 to 1 per channel ('all', 'r', 'g', 'b')
  const LINE = [[0, 0], [1, 1]];
  /** The curves of a Curves effect's settings (older ones kept five sliders c0…c4 for one channel). */
  function curveOf(p) {
    if (p.curve && typeof p.curve === 'object') return Object.assign({ all: LINE, r: LINE, g: LINE, b: LINE }, p.curve);
    const out = { all: LINE, r: LINE, g: LINE, b: LINE };
    if (p.c0 != null) out[p.ch && p.ch !== 'all' ? p.ch : 'all'] = [p.c0, p.c1, p.c2, p.c3, p.c4].map((v, i) => [i / 4, U.clamp(v > 1 ? v / 100 : v, 0, 1)]);
    return out;
  }
  /** A smooth curve through the points that never overshoots between them (monotone cubic): y at x. */
  function curveFn(pts) {
    const P = (pts && pts.length >= 2 ? pts : LINE).slice().sort((a, b) => a[0] - b[0]), n = P.length, dx = [], dl = [], m = [];
    for (let k = 0; k < n - 1; k++) { dx.push(Math.max(1e-6, P[k + 1][0] - P[k][0])); dl.push((P[k + 1][1] - P[k][1]) / dx[k]); }
    m[0] = dl[0]; m[n - 1] = dl[n - 2]; for (let k = 1; k < n - 1; k++) m[k] = dl[k - 1] * dl[k] <= 0 ? 0 : (dl[k - 1] + dl[k]) / 2;
    for (let k = 0; k < n - 1; k++) { if (dl[k] === 0) { m[k] = m[k + 1] = 0; continue; } const a = m[k] / dl[k], b = m[k + 1] / dl[k], t = a * a + b * b; if (t > 9) { const q = 3 / Math.sqrt(t); m[k] = q * a * dl[k]; m[k + 1] = q * b * dl[k]; } }
    return x => { if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1]; let k = 0; while (k < n - 2 && x > P[k + 1][0]) k++;
      const h = dx[k], t = (x - P[k][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * P[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * P[k + 1][1] + (t3 - t2) * h * m[k + 1]; };
  }
  function curveLut(pts) { const f = curveFn(pts), L = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) L[v] = 255 * U.clamp(f(v / 255), 0, 1); return L; }
  // ---------- pixel steps: (d: RGBA data, src: a copy of it, W, H, s: the step)
  const PIX = {
    posterize(d, src, W, H, s) { const L = Math.max(2, Math.round(s.p.levels)), q = (L - 1) / 255, iq = 255 / (L - 1); for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] = Math.round(d[i] * q) * iq; d[i + 1] = Math.round(d[i + 1] * q) * iq; d[i + 2] = Math.round(d[i + 2] * q) * iq; } },
    toon(d, src, W, H, s) { // light in a few flat bands, the colors kept
      const B = Math.max(2, Math.round(s.p.bands)), soft = U.clamp(s.p.soft, 0, 1);
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const l = lumOf(d[i], d[i + 1], d[i + 2]) / 255, f = l * B, b0 = Math.floor(f), fr = f - b0, step = fr > 1 - soft * 0.5 ? b0 + smoothstep(1 - soft * 0.5, 1, fr) : b0;
        const ql = U.clamp((step + 0.5) / B, 0, 1), k = l > 0.004 ? ql / l : 0; d[i] = U.clamp(d[i] * k, 0, 255); d[i + 1] = U.clamp(d[i + 1] * k, 0, 255); d[i + 2] = U.clamp(d[i + 2] * k, 0, 255); if (l <= 0.004) { d[i] = d[i + 1] = d[i + 2] = ql * 255; } }
      if (s.p.edge > 0) PIX.ink(d, src, W, H, { p: { width: s.p.edge, color: s.p.edgeColor, detail: 0.5, around: 'yes' }, sc: s.sc });
    },
    ink(d, src, W, H, s) { // lines where the picture changes (and around it): a drawn look
      const w = Math.max(1, Math.round(s.p.width * s.sc * 0.5)), [cr, cg, cb] = hex(s.p.color), thr = 6 + (1 - U.clamp(s.p.detail, 0, 1)) * 110, around = s.p.around !== 'no', N = W * H, L = new Float32Array(N), A = new Uint8Array(N);
      for (let p = 0, i = 0; p < N; p++, i += 4) { const a = src[i + 3]; A[p] = a; L[p] = a ? lumOf(src[i], src[i + 1], src[i + 2]) * a / 255 + (255 - a) : 255; }
      for (let y = 0; y < H; y++) { const row = y * W, yu = (y < w ? 0 : y - w) * W, yd = (y + w >= H ? H - 1 : y + w) * W;
        for (let x = 0; x < W; x++) { const p = row + x, a = A[p]; if (!a && !around) continue; const pl = row + (x < w ? 0 : x - w), pr = row + (x + w >= W ? W - 1 : x + w), pu = yu + x, pd = yd + x;
          const ga = around ? Math.abs(A[pl] - A[pr]) + Math.abs(A[pu] - A[pd]) : 0, gl = a ? Math.abs(L[pl] - L[pr]) + Math.abs(L[pu] - L[pd]) : 0, m = gl > ga ? gl : ga; if (m < thr) continue;
          const k = m >= thr + 60 ? 1 : smoothstep(thr, thr + 60, m), i = p * 4; d[i] += (cr - d[i]) * k; d[i + 1] += (cg - d[i + 1]) * k; d[i + 2] += (cb - d[i + 2]) * k; if (around && d[i + 3] < 255 * k) d[i + 3] = 255 * k; } }
    },
    grain(d, src, W, H, s) { const a = s.p.amt * 70, z = Math.max(1, s.p.size * s.sc), col = s.p.color === 'color', fr = s.p.move === 'no' ? 0 : Math.floor(s.T * 24), sd = s.seed + fr * 7919;
      for (let y = 0; y < H; y++) { const gy = Math.floor(y / z); for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (!d[i + 3]) continue; const gx = Math.floor(x / z), n = (hash(gx, gy, sd) - 0.5) * a;
        if (col) { d[i] += n; d[i + 1] += (hash(gx, gy, sd + 1) - 0.5) * a; d[i + 2] += (hash(gx, gy, sd + 2) - 0.5) * a; } else { d[i] += n; d[i + 1] += n; d[i + 2] += n; } } } },
    vhs(d, src, W, H, s) { // an old tape: scan lines, colors apart, a wobbling picture, static and noise bands rolling down
      const p = s.p, sc = s.sc, sh = Math.round(p.shift * sc), wob = p.wobble * sc, ln = U.clamp(p.lines, 0, 1), T = s.T, gap = Math.max(2, Math.round(p.lineSize * 2 * sc)), on = Math.max(1, Math.round(gap * U.clamp(p.lineThick, 0.05, 0.95)));
      const nb = Math.max(0, Math.round(p.bands)), bh = Math.max(1, p.bandSize * sc), bs = p.bandSpeed, tear = p.bandTear * sc, bAmt = U.clamp(p.band, 0, 1), nz0 = p.noise * 1.2, sat = 1 + p.sat;
      const bandY = k => (((T * bs * 0.25 + hash(k, 3, s.seed) * 1.7) % 1.3) - 0.15) * H; const bys = Array.from({ length: nb }, (_, k) => bandY(k)), fr = Math.floor(T * 30);
      for (let y = 0; y < H; y++) {
        let inB = 0; for (const by of bys) { const dd = Math.abs(y - by); if (dd < bh) inB = Math.max(inB, 1 - dd / bh); } inB *= bAmt;
        const off = Math.round(Math.sin(y * 0.031 / sc + T * 4.1) * wob * 0.4 + (inB ? (hash(y >> 1, fr, s.seed) - 0.5) * tear * 2 * inB : 0)), dark = (y % gap) < on ? 1 - ln * 0.6 : 1, r0 = y * W * 4;
        for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, xr = U.clamp(x + off + sh, 0, W - 1), xg = U.clamp(x + off, 0, W - 1), xb = U.clamp(x + off - sh, 0, W - 1);
          const ar = src[r0 + xr * 4 + 3], ag = src[r0 + xg * 4 + 3], ab = src[r0 + xb * 4 + 3], a = Math.max(ar, ag, ab); if (!a) { d[i + 3] = 0; continue; }
          let r = src[r0 + xr * 4] * (ar / a), g = src[r0 + xg * 4 + 1] * (ag / a), b = src[r0 + xb * 4 + 2] * (ab / a);
          if (sat !== 1) { const l = lumOf(r, g, b); r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat; }
          const nz = (nz0 ? (hash(x, y, fr + s.seed) - 0.5) * nz0 : 0) + (inB ? (hash(x >> 1, y, fr) - 0.5) * 180 * inB : 0) + (inB > 0.6 && hash(x >> 3, y >> 1, fr + 5) > 0.93 ? 120 * inB : 0);
          d[i] = r * dark + nz; d[i + 1] = g * dark + nz; d[i + 2] = b * dark + nz; d[i + 3] = a; } } },
    split(d, src, W, H, s) { const a = s.p.angle * Math.PI / 180, dx = Math.round(Math.cos(a) * s.p.dist * s.sc), dy = Math.round(Math.sin(a) * s.p.dist * s.sc);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, xr = U.clamp(x - dx, 0, W - 1), yr = U.clamp(y - dy, 0, H - 1), xb = U.clamp(x + dx, 0, W - 1), yb = U.clamp(y + dy, 0, H - 1), ir = (yr * W + xr) * 4, ib = (yb * W + xb) * 4;
        const a = Math.max(src[i + 3], src[ir + 3], src[ib + 3]); if (!a) continue; d[i] = src[ir] * src[ir + 3] / a; d[i + 1] = src[i + 1] * src[i + 3] / a; d[i + 2] = src[ib + 2] * src[ib + 3] / a; d[i + 3] = a; } },
    duotone(d, src, W, H, s) { const A = hex(s.p.dark), B = hex(s.p.light), m = U.clamp(s.p.mix, 0, 1);
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const l = lumOf(d[i], d[i + 1], d[i + 2]) / 255; for (let c = 0; c < 3; c++) d[i + c] += (A[c] + (B[c] - A[c]) * l - d[i + c]) * m; } },
    warm(d, src, W, H, s) { const t = s.p.temp * 0.6, g = s.p.tint * 0.6; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] += t; d[i + 2] -= t; d[i + 1] += g; d[i] -= g * 0.3; d[i + 2] -= g * 0.3; } },
    key(d, src, W, H, s) { // see-through where the picture is the key color
      const K = hex(s.p.color), tol = s.p.tol * 2.2, soft = Math.max(1, s.p.soft * 2.2), sp = U.clamp(s.p.spill, 0, 1), kc = K.indexOf(Math.max(...K));
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const r = d[i], g = d[i + 1], b = d[i + 2];
        const kl = lumOf(K[0], K[1], K[2]), l = lumOf(r, g, b), dr = (r - l) - (K[0] - kl), dg = (g - l) - (K[1] - kl), db = (b - l) - (K[2] - kl), dist = Math.sqrt(dr * dr + dg * dg + db * db) + Math.abs(l - kl) * 0.25;
        d[i + 3] *= smoothstep(tol, tol + soft, dist);
        const near = sp > 0 ? sp * (1 - smoothstep(tol, tol + soft + 90, dist)) : 0; /* spill: only colors close to the key lose its tint */
        if (near > 0) { const o1 = d[i + (kc + 1) % 3], o2 = d[i + (kc + 2) % 3], cap = (o1 + o2) / 2; if (d[i + kc] > cap) d[i + kc] -= (d[i + kc] - cap) * near; } } },
    glitch(d, src, W, H, s) { const step = Math.floor(s.T * 10), amt = s.p.amt, n = Math.max(1, Math.round(s.p.slices)), sd = s.seed + step * 131;
      if (hash(step, 7, s.seed) > 0.35 + 0.6 * (1 - Math.min(1, amt))) { // glitches come and go
        for (let k = 0; k < n; k++) { const y0 = Math.floor(hash(k, 1, sd) * H), hh = Math.max(1, Math.floor(hash(k, 2, sd) * H * 0.08)), off = Math.round((hash(k, 3, sd) - 0.5) * 120 * amt * s.sc), cs = Math.round((hash(k, 4, sd) - 0.5) * 16 * amt * s.sc);
          for (let y = y0; y < Math.min(H, y0 + hh); y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, xs = U.clamp(x - off, 0, W - 1), j = (y * W + xs) * 4, jr = (y * W + U.clamp(xs - cs, 0, W - 1)) * 4; d[i] = src[jr]; d[i + 1] = src[j + 1]; d[i + 2] = src[j + 2]; d[i + 3] = Math.max(src[j + 3], src[jr + 3]); } } } },
    lut(d, L, ch) { const R = ch === 'all' || ch === 'r', G = ch === 'all' || ch === 'g', B = ch === 'all' || ch === 'b'; for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; if (R) d[i] = L[d[i]]; if (G) d[i + 1] = L[d[i + 1]]; if (B) d[i + 2] = L[d[i + 2]]; } },
    levels(d, src, W, H, s) { const p = s.p, a = Math.min(p.inB, p.inW - 1), b = Math.max(p.inW, a + 1), g = 1 / Math.max(0.05, p.gamma), L = new Uint8ClampedArray(256);
      for (let v = 0; v < 256; v++) { const u = U.clamp((v - a) / (b - a), 0, 1); L[v] = p.outB + (p.outW - p.outB) * Math.pow(u, g); } PIX.lut(d, L, p.ch); },
    curves(d, src, W, H, s) { // a smooth curve per channel through its points (Photoshop's Curves): RGB, then red, green, blue
      const cv = curveOf(s.p), lut = k => curveLut(cv[k]), A = lut('all'), R = lut('r'), G = lut('g'), B = lut('b');
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; d[i] = A[R[d[i]]]; d[i + 1] = A[G[d[i + 1]]]; d[i + 2] = A[B[d[i + 2]]]; } },
    exposure(d, src, W, H, s) { const p = s.p, k = Math.pow(2, p.ev), g = 1 / Math.max(0.05, p.gamma), L = new Uint8ClampedArray(256); for (let v = 0; v < 256; v++) L[v] = 255 * Math.pow(U.clamp((v / 255) * k + p.off, 0, 1), g); PIX.lut(d, L, 'all'); },
    invert(d, src, W, H, s) { const a = U.clamp(s.p.amt, 0, 1); for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; for (let c = 0; c < 3; c++) d[i + c] += (255 - 2 * d[i + c]) * a; } },
    threshold(d, src, W, H, s) { const p = s.p, t = p.level * 255, sf = Math.max(1, p.soft * 255), A = hex(p.dark), B = hex(p.light);
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const k = smoothstep(t - sf / 2, t + sf / 2, lumOf(d[i], d[i + 1], d[i + 2])); for (let c = 0; c < 3; c++) d[i + c] = A[c] + (B[c] - A[c]) * k; } },
    sharpen(d, src, W, H, s) { const a = s.p.amt, r = Math.max(1, Math.round(s.p.radius * s.sc)), rw = r * W * 4, r4 = r * 4;
      for (let y = r; y < H - r; y++) for (let x = r; x < W - r; x++) { const i = (y * W + x) * 4; if (!src[i + 3]) continue; for (let c = 0; c < 3; c++) { const v = src[i + c]; d[i + c] = v + a * (4 * v - src[i + c - r4] - src[i + c + r4] - src[i + c - rw] - src[i + c + rw]) / 4; } } },
    colorize(d, src, W, H, s) { const K = hex(s.p.color), kl = Math.max(1, lumOf(K[0], K[1], K[2])), a = U.clamp(s.p.amt, 0, 1);
      for (let i = 0; i < d.length; i += 4) { if (!d[i + 3]) continue; const l = lumOf(d[i], d[i + 1], d[i + 2]), f = l / kl; for (let c = 0; c < 3; c++) { const t = l < kl ? K[c] * f : K[c] + (255 - K[c]) * (l - kl) / Math.max(1, 255 - kl); d[i + c] += (t - d[i + c]) * a; } } },
    bright(d, src, W, H, s) { const t = s.p.thr * 2.55; for (let i = 0; i < d.length; i += 4) { const l = lumOf(d[i], d[i + 1], d[i + 2]); const k = d[i + 3] ? smoothstep(t, t + 40, l) : 0; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; d[i + 3] *= k; } },
  };

  // ---------- canvas steps: (c: the picture's context, W, H, s, cv: the picture) — they draw over the picture
  const CAN = {
    pixelate(c, W, H, s, cv) { const z = Math.max(1, s.p.size * s.sc), w = Math.max(1, Math.round(W / z)), h = Math.max(1, Math.round(H / z)), [t, tx] = cvs('pxs', w, h); tx.clearRect(0, 0, w, h); tx.drawImage(cv, 0, 0, w, h);
      c.clearRect(0, 0, W, H); c.imageSmoothingEnabled = false; c.drawImage(t, 0, 0, w, h, 0, 0, W, H); c.imageSmoothingEnabled = true; },
    halftone(c, W, H, s, cv) { // dots that grow in the dark parts, like print
      const z = Math.max(2, (s.p.space || s.p.size) * s.sc), dot = Math.max(1, s.p.size * s.sc), rnd = U.clamp(s.p.rnd || 0, 0, 1), a = s.p.angle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), ink = s.p.style === 'ink', [cr, cg, cb] = hex(s.p.ink);
      const [t, tx] = cvs('hts', W, H); tx.clearRect(0, 0, W, H); tx.drawImage(cv, 0, 0); // the colors are read from a smaller copy (one dot needs one color)
      const q = Math.max(1, Math.floor(z / 3)), sw = Math.max(1, Math.ceil(W / q)), shh = Math.max(1, Math.ceil(H / q)), [, sx] = cvs('htq', sw, shh); sx.clearRect(0, 0, sw, shh); sx.drawImage(cv, 0, 0, sw, shh); const src = sx.getImageData(0, 0, sw, shh).data;
      c.save(); c.globalCompositeOperation = 'source-in'; c.fillStyle = s.p.paper; c.fillRect(0, 0, W, H); c.restore(); // the paper, where the picture is
      c.save(); c.globalCompositeOperation = 'source-atop'; const R = Math.hypot(W, H) / 2, cx = W / 2, cy = H / 2, n = Math.ceil(R / z) + 1;
      if (ink) { c.fillStyle = `rgb(${cr},${cg},${cb})`; c.beginPath(); }
      for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
        const x = cx + (i * ca - j * sa) * z, y = cy + (i * sa + j * ca) * z; if (x < -z || y < -z || x > W + z || y > H + z) continue;
        const px = U.clamp(Math.round(x / q), 0, sw - 1), py = U.clamp(Math.round(y / q), 0, shh - 1), k = (py * sw + px) * 4, al = src[k + 3] / 255; if (al < 0.02) continue;
        const l = lumOf(src[k], src[k + 1], src[k + 2]) / 255, r = dot * 0.72 * (rnd ? 1 - rnd * hash(i, j, s.seed) : 1) * Math.sqrt(ink ? (1 - l) * al : al * (0.35 + 0.65 * (1 - l * 0.7))); if (r < 0.3) continue;
        if (ink) { c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); } else { c.fillStyle = `rgb(${src[k]},${src[k + 1]},${src[k + 2]})`; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
      }
      if (ink) c.fill(); c.restore();
      if (s.p.mix < 1) { c.save(); c.globalAlpha = 1 - U.clamp(s.p.mix, 0, 1); c.globalCompositeOperation = 'source-atop'; c.drawImage(t, 0, 0); c.restore(); }
    },
    vignette(c, W, H, s) { // darker (or colored) toward the edges, around a center you can move
      const p = s.p, cx = W * U.clamp(p.cx, -0.5, 1.5), cy = H * U.clamp(p.cy, -0.5, 1.5), fit = p.shape === 'screen', R0 = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)), [r, gg, b] = hex(p.color);
      const R = fit ? Math.hypot(W, H) / 2 : R0, r0 = R * U.clamp(p.size, 0, 1), g = c.createRadialGradient(0, 0, r0 * (1 - U.clamp(p.soft, 0, 1)), 0, 0, Math.max(r0 + 1, R));
      g.addColorStop(0, `rgba(${r},${gg},${b},0)`); g.addColorStop(1, `rgba(${r},${gg},${b},${U.clamp(p.amt, 0, 1)})`);
      c.save(); c.globalCompositeOperation = 'source-atop'; c.translate(cx, cy); if (fit) c.scale(W / Math.hypot(W, H) * 1.414, H / Math.hypot(W, H) * 1.414); c.fillStyle = g; const big = Math.hypot(W, H) * 3; c.fillRect(-big, -big, big * 2, big * 2); c.restore(); },
    bloom(c, W, H, s, cv) { const q = 4, w = Math.max(1, Math.ceil(W / q)), h = Math.max(1, Math.ceil(H / q)); // worked out at a quarter size: it is blurred anyway
      const [t, tx] = cvs('blm', w, h); tx.clearRect(0, 0, w, h); tx.drawImage(cv, 0, 0, w, h); const im = tx.getImageData(0, 0, w, h); PIX.bright(im.data, null, w, h, s); tx.putImageData(im, 0, 0);
      const [b, bx] = cvs('blm2', w, h); bx.clearRect(0, 0, w, h); bx.filter = `blur(${Math.max(0.5, s.p.radius * s.sc / q)}px)`; bx.drawImage(t, 0, 0); bx.filter = 'none';
      c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = U.clamp(s.p.amt, 0, 3) / 3; for (let k = 0; k < 3; k++) c.drawImage(b, 0, 0, w, h, 0, 0, W, H); c.restore(); },
    leak(c, W, H, s) { // soft colored light drifting across, like light getting into an old camera
      const [r, g, b] = hex(s.p.color), A = U.clamp(s.p.amt, 0, 1), T = s.T * 0.25; c.save(); c.globalCompositeOperation = 'source-atop';
      for (let k = 0; k < 3; k++) { const x = W * (0.5 + 0.55 * Math.sin(T * (0.7 + k * 0.31) + k * 2.1 + s.seed)), y = H * (0.5 + 0.5 * Math.cos(T * (0.53 + k * 0.23) + k * 1.3)), R = Math.max(W, H) * (0.35 + 0.15 * k);
        const gr = c.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(${r},${g},${b},${A * (0.7 - k * 0.18)})`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`); c.globalCompositeOperation = 'screen'; c.fillStyle = gr; c.fillRect(0, 0, W, H); }
      c.globalCompositeOperation = 'destination-in'; c.restore(); },
  };
  /** Run the steps on picture cv (not changed): returns a canvas with the result. */
  function run(cv, steps, sc) {
    const W = cv.width, H = cv.height; if (!W || !H || !steps.length) return cv; const [o, c] = cvs('out', W, H); c.clearRect(0, 0, W, H); c.drawImage(cv, 0, 0);
    let im = null; const flush = () => { if (im) { c.putImageData(im, 0, 0); im = null; } };
    for (const s of steps) {
      s.sc = sc || 1;
      if (PIX[s.k]) { if (!im) im = c.getImageData(0, 0, W, H); const src = s.k === 'ink' || s.k === 'toon' || s.k === 'sharpen' || s.k === 'vhs' || s.k === 'split' || s.k === 'glitch' ? new Uint8ClampedArray(im.data) : null; PIX[s.k](im.data, src, W, H, s); }
      else if (CAN[s.k]) { flush(); const [t, tx] = cvs('snap', W, H); tx.clearRect(0, 0, W, H); tx.drawImage(o, 0, 0); if (s.k === 'leak') { c.save(); CAN.leak(c, W, H, s); c.restore(); c.globalCompositeOperation = 'destination-in'; c.drawImage(t, 0, 0); c.globalCompositeOperation = 'source-over'; } else CAN[s.k](c, W, H, s, t); }
    }
    flush(); return o;
  }
  SB.pxFilters = { run, PIX, CAN, curveOf, curveFn };

  // ---------- the filters, as effects (Effects › Filters)
  const N = (label, min, max, step, def) => ({ label, min, max, step, def }), C = (label, def) => ({ label, type: 'color', def }), O = (label, options, def) => ({ label, options, def });
  const P = (x, k) => { const v = x.e[k]; return v == null ? x.d.params[k].def : v; };
  /** A filter: its settings become the step's p (pct: settings shown in % that the step reads as 0…1). */
  function filter(id, label, params, k, opt = {}) {
    SB.effect(Object.assign({ id, label, cat: 'static', filter: true, params, apply(r, x) {
      const p = {}; for (const n in params) p[n] = P(Object.assign({ d: SB.effects.get(id) }, x), n); for (const n of opt.pct || []) p[n] /= 100;
      if (opt.css) opt.css(r, p); if (k && (!opt.need || opt.need(p))) (r.px || (r.px = [])).push({ k, p, T: x.T, seed: x.seed });
    } }, opt.def || {}));
  }
  /** Settings in a group: a header above them in the panel (gp), so names stay short. */
  const gp = (group, params) => { for (const k in params) params[k].group = group; return params; };
  const A = (label, min, max, def) => ({ label, min, max, step: 1, def, ui: 'angle' }), SPEED = () => Object.assign({}, SB.FX_PARAMS.speed, { group: 'Animation' });
  filter('fPosterize', 'Posterize (fewer colors)', { levels: N('Colors', 2, 16, 1, 5) }, 'posterize');
  filter('fToon', 'Cel shading (toon)', Object.assign(gp('Light', { bands: N('Bands', 2, 8, 1, 3), soft: N('Soft edges', 0, 100, 1, 20) }), gp('Ink lines', { edge: N('Width', 0, 8, 0.5, 2), edgeColor: C('Color', '#1B1A2E') })), 'toon', { pct: ['soft'] });
  filter('fInk', 'Ink outline', { width: N('Width', 1, 12, 0.5, 3), color: C('Color', '#1B1A2E'), detail: N('Inner detail', 0, 100, 1, 50), around: O('Outside edge', { yes: 'Lined', no: 'Not lined' }, 'yes') }, 'ink', { pct: ['detail'] });
  filter('fHalftone', 'Halftone (print dots)', Object.assign({ mix: N('Amount', 0, 100, 1, 100) }, gp('Dots', { style: O('Look', { color: 'In its colors', ink: 'Ink on paper' }, 'color'), size: N('Size', 2, 60, 1, 10), space: N('Spacing', 3, 80, 1, 10), rnd: N('Random size', 0, 100, 1, 0), angle: A('Angle', -90, 90, 45) }), gp('Colors', { ink: C('Ink', '#1B1A2E'), paper: C('Paper', '#FFF8EC') })), 'halftone', { pct: ['mix', 'rnd'] });
  filter('fGrain', 'Film grain', { amt: N('Amount', 0, 200, 1, 60), size: N('Size', 1, 6, 0.5, 1.5), color: O('Grain', { mono: 'Gray', color: 'Colored' }, 'mono'), move: O('Moving', { yes: 'Every frame', no: 'Still' }, 'yes') }, 'grain', { pct: ['amt'], def: { moves: e => e.move !== 'no' } });
  filter('fVhs', 'VHS tape', Object.assign(
    gp('Scan lines', { lines: N('Darkness', 0, 100, 1, 45), lineSize: N('Size', 0.5, 12, 0.5, 1.5), lineThick: N('Thickness', 5, 95, 1, 50) }),
    gp('Picture', { shift: N('Color shift', 0, 20, 0.5, 3), wobble: N('Wobble', 0, 10, 0.5, 2), noise: N('Static', 0, 100, 1, 20), sat: N('Color', -100, 100, 1, 0), soft: N('Blur', 0, 4, 0.1, 0.6) }),
    gp('Noise bands', { band: N('Strength', 0, 100, 1, 70), bands: N('Count', 0, 5, 1, 1), bandSize: N('Height', 2, 200, 1, 18), bandSpeed: N('Speed', 0, 10, 0.1, 1.5), bandTear: N('Tear', 0, 100, 1, 25) }),
    { speed: SPEED() }), 'vhs', { pct: ['lines', 'lineThick', 'band', 'sat'], css: (r, p) => { if (p.soft > 0) r.filters.push(`blur(${(p.soft * 0.5).toFixed(2)}px)`); }, def: { moves: () => true } });
  filter('fSplit', 'Color split (RGB)', { dist: N('Distance', 0, 40, 0.5, 4), angle: A('Direction', -180, 180, 0) }, 'split');
  filter('fPixelate', 'Pixelate', { size: N('Pixel size', 2, 80, 1, 12) }, 'pixelate');
  filter('fDuotone', 'Duotone', { dark: C('Shadows', '#24213F'), light: C('Lights', '#FFC94D'), mix: N('Amount', 0, 100, 1, 100) }, 'duotone', { pct: ['mix'] });
  filter('fGrade', 'Color grade', Object.assign(gp('Light', { bright: N('Brightness', -100, 100, 1, 0), contrast: N('Contrast', -100, 100, 1, 0) }), gp('Color', { sat: N('Saturation', -100, 100, 1, 0), temp: N('Warmth', -100, 100, 1, 0), tint: N('Green ↔ pink', -100, 100, 1, 0), hue: A('Hue', -180, 180, 0) })), 'warm',
    { need: p => !!(p.temp || p.tint), css: (r, p) => { if (p.bright) r.filters.push(`brightness(${(1 + p.bright / 100).toFixed(3)})`); if (p.contrast) r.filters.push(`contrast(${(1 + p.contrast / 100).toFixed(3)})`); if (p.sat) r.filters.push(`saturate(${(1 + p.sat / 100).toFixed(3)})`); if (p.hue) r.filters.push(`hue-rotate(${p.hue}deg)`); } });
  filter('fVignette', 'Vignette', { amt: N('Amount', 0, 100, 1, 55), size: N('Size', 0, 100, 1, 55), soft: N('Softness', 0, 100, 1, 70), cx: Object.assign(N('Center', -50, 150, 1, 50), { ui: 'pad', pair: 'cy' }), cy: Object.assign(N('Center Y', -50, 150, 1, 50), { hide: true }), shape: O('Shape', { round: 'Round', screen: 'Oval (screen)' }, 'round'), color: C('Color', '#000000') }, 'vignette', { pct: ['amt', 'size', 'soft', 'cx', 'cy'] });
  filter('fKey', 'Key color (green screen)', { color: C('Key color', '#00FF00'), tol: N('Tolerance', 0, 100, 1, 30), soft: N('Softness', 0, 100, 1, 15), spill: N('Remove spill', 0, 100, 1, 60) }, 'key', { pct: ['spill'] });
  const H = l => ({ label: l, min: 0, max: 255, step: 1, hide: true });
  filter('fLevels', 'Levels', { lv: { label: 'Levels', ui: 'levels', def: null }, ch: Object.assign(O('Channel', { all: 'RGB', r: 'Red', g: 'Green', b: 'Blue' }, 'all'), { hide: true }),
    inB: Object.assign(H('Input black'), { def: 0 }), gamma: { label: 'Midtones', min: 0.1, max: 4, step: 0.01, def: 1, hide: true }, inW: Object.assign(H('Input white'), { def: 255 }), outB: Object.assign(H('Output black'), { def: 0 }), outW: Object.assign(H('Output white'), { def: 255 }) }, 'levels');
  filter('fCurves', 'Curves', { curve: { label: 'Curves', ui: 'curves', def: null } }, 'curves');
  filter('fExposure', 'Exposure', { ev: N('Exposure', -4, 4, 0.05, 0), off: N('Offset', -50, 50, 1, 0), gamma: N('Gamma', 0.2, 3, 0.01, 1) }, 'exposure', { pct: ['off'] });
  filter('fInvert', 'Invert colors', { amt: N('Amount', 0, 100, 1, 100) }, 'invert', { pct: ['amt'] });
  filter('fThreshold', 'Threshold (two colors)', { level: N('Cut at', 0, 100, 1, 50), soft: N('Softness', 0, 100, 1, 4), dark: C('Dark', '#000000'), light: C('Light', '#FFFFFF') }, 'threshold', { pct: ['level', 'soft'] });
  filter('fSharpen', 'Sharpen', { amt: N('Amount', 0, 4, 0.05, 1), radius: N('Radius', 0.5, 6, 0.5, 1) }, 'sharpen');
  filter('fColorize', 'Colorize (tint)', { color: C('Color', '#E8730C'), amt: N('Amount', 0, 100, 1, 70) }, 'colorize', { pct: ['amt'] });
  filter('fBloom', 'Bloom (glowing lights)', { thr: N('Threshold', 0, 100, 1, 70), amt: N('Strength', 0, 3, 0.05, 1), radius: N('Spread', 1, 80, 1, 18) }, 'bloom');
  filter('fGlitch', 'Glitch', { amt: N('Amount', 0, 2, 0.05, 1), slices: N('Slices', 1, 30, 1, 8), speed: SPEED() }, 'glitch', { def: { moves: () => true } });
  filter('fLeak', 'Light leak', { amt: N('Amount', 0, 100, 1, 45), color: C('Color', '#FF8A3D'), speed: SPEED() }, 'leak', { pct: ['amt'], def: { moves: () => true } });
  // the older effects' angles get the dial too, with shorter names
  for (const d of SB.effects.where(() => true)) for (const [k, p] of Object.entries(d.params || {})) if (k === 'angle' && p.min != null && !p.ui) { p.ui = 'angle'; p.label = p.label.replace(/\s*\(°\)/, ''); }
})(window.SB);
