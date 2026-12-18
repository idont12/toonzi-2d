/* Sound → motion: controllers that move with the music, and lip sync (mouth shapes from a voice).
   SB.audioScan.analyse(src) mixes the chosen sound (an audio or video layer, or 'all'), on the main timeline's clock, and
   measures it 60 times a second (an FFT of each moment):
     bands: bass (20–250 Hz), mid (the melody, 250–4000 Hz), high (4–11 kHz), vol (loudness), each 0…1;
            pitch (low ↔ high, around the sound's own middle note), bright (dull ↔ bright), pan (left ↔ right), each -1…1
     speech: e (loudness), f1 (200–900 Hz), f2 (900–1800), f3 (1800–3500), fr (3.5–8 kHz, hiss: shares of 200–8000 Hz),
             br (dB of 1–3 kHz over 250–1000 Hz: how bright the vowel is)
   Nothing is played or uploaded: it all runs here. The results are keyframes (so they play everywhere, exports included,
   and stay editable):
     SB.audioScan.bake(c)         a controller's c.audio = { src, band, mode, amt, smooth, gate, and from, to (mode 'one': quiet → loud)
                                  or low, rest, high (mode 'both': low ← rest → high) } → x/y keys
     SB.audioScan.lipSync(t)      a drawing's frames or a controller's points, each with a mouth shape (t.mouth = { index: shape }),
                                  and t.lip = { src, detail } → 'frame' keys (drawing) or x/y keys (controller), held */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, tree = SB.tree, TR = SB.tracks;
  const RATE = 60, SR = 22050, N = 1024; // measurements a second, sample rate for listening, FFT size (46 ms)

  // ---------- FFT (radix 2, in place)
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) {
      const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let k = 0; k < len / 2; k++) {
        const p = i + k, q = p + len / 2, tr = re[q] * cr - im[q] * ci, ti = re[q] * ci + im[q] * cr;
        re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } }
    }
  }
  const pct = (arr, q) => { const a = Array.from(arr).filter(v => v > 0).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : 1; };

  /** The pitch (Hz) of the moment around sample c (YIN, at half the rate), or 0 when it has none (noise, silence, chords). */
  const PW = 512, LAG0 = Math.floor(SR / 2 / 900), LAG1 = Math.ceil(SR / 2 / 70), dif = new Float32Array(LAG1 + 1), xs = new Float32Array(PW + LAG1 + 1);
  function pitchAt(d, c) {
    const a0 = c - PW; for (let j = 0; j < PW + LAG1; j++) { const q = a0 + j * 2; xs[j] = ((d[q] || 0) + (d[q + 1] || 0)) / 2; }
    let run = 0; dif[0] = 1;
    for (let lag = 1; lag <= LAG1; lag++) { let s = 0; for (let j = 0; j < PW; j++) { const v = xs[j] - xs[j + lag]; s += v * v; } run += s; dif[lag] = run > 0 ? s * lag / run : 1; }
    for (let lag = LAG0; lag < LAG1; lag++) if (dif[lag] < 0.15) { while (lag + 1 < LAG1 && dif[lag + 1] < dif[lag]) lag++; const a = dif[lag - 1], b = dif[lag], cc = dif[lag + 1], sh = (a - cc) / (2 * (a - 2 * b + cc) || 1); return SR / 2 / (lag + U.clamp(sh, -1, 1)); }
    return 0;
  }
  /** The sound sources of this screen: audio and video layers with their file. */
  const sources = () => tree.all().filter(o => (o.type === 'audio' || o.type === 'video') && o.mediaId && SB.media.get && SB.media.get(o.mediaId));
  const srcName = id => id === 'all' ? 'All sound' : (tree.find(id) || {}).name || '?';
  /** Where a source plays on the main timeline: [from, to] (everything: the whole screen). */
  function span(src) {
    const D = S.project.duration, o = src !== 'all' && tree.find(src); if (!o) return [0, D];
    const w = tree.windows(o); return w.length ? [Math.max(0, Math.min(...w.map(x => x[0]))), Math.min(D, Math.max(...w.map(x => x[1])))] : [0, 0];
  }

  const cache = new Map();
  /** Measure a source (cached until it or the screen's length changes). */
  async function analyse(src) {
    const D = S.project.duration, o = src !== 'all' ? tree.find(src) : null; if (src !== 'all' && !o) throw new Error('That sound layer is gone.');
    const key = JSON.stringify([src, D, (o ? [o] : sources()).map(x => [x.mediaId, x.start, x.dur, x.parts, x.inPoint, x.tracks && x.tracks.speed, x.speed, tree.windows(x)])]);
    if (cache.has(key)) return cache.get(key);
    const buf = await SB.media.mix(D, { only: o ? [o] : null, sr: SR, ch: 2 }); if (!buf) throw new Error('No sound to listen to: add an audio (or video) layer first.');
    const Lc = buf.getChannelData(0), Rc = buf.numberOfChannels > 1 ? buf.getChannelData(1) : Lc, d = new Float32Array(Lc.length); for (let i = 0; i < d.length; i++) d[i] = (Lc[i] + Rc[i]) / 2;
    const n = Math.max(1, Math.floor(D * RATE)), hop = SR / RATE, bin = SR / N, win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
    const B = { bass: [20, 250], mid: [250, 4000], high: [4000, 11000] }, SP = { f1: [200, 900], f2: [900, 1800], f3: [1800, 3500], fr: [3500, 8000] };
    const out = { n, dt: 1 / RATE, bands: {}, speech: {} }; for (const k of ['bass', 'mid', 'high', 'vol', 'pitch', 'bright', 'pan']) out.bands[k] = new Float32Array(n); for (const k of ['e', 'f1', 'f2', 'f3', 'fr', 'br']) out.speech[k] = new Float32Array(n);
    const f0 = new Float32Array(n), panR = new Float32Array(n);
    const re = new Float32Array(N), im = new Float32Array(N), sum = (lo, hi) => { let s = 0; for (let k = Math.max(1, Math.floor(lo / bin)); k <= Math.min(N / 2 - 1, Math.ceil(hi / bin)); k++) s += re[k] * re[k] + im[k] * im[k]; return s; };
    for (let i = 0; i < n; i++) {
      const c = Math.round(i * hop); let rms = 0, rl = 0, rr = 0;
      for (let j = 0; j < N; j++) { const q = c - N / 2 + j, v = d[q] || 0; rms += v * v; re[j] = v * win[j]; im[j] = 0; if (Lc !== Rc) { rl += (Lc[q] || 0) ** 2; rr += (Rc[q] || 0) ** 2; } }
      f0[i] = rms / N > 1e-6 ? pitchAt(d, c) : 0; panR[i] = Lc !== Rc && rl + rr > 1e-6 ? (Math.sqrt(rr) - Math.sqrt(rl)) / (Math.sqrt(rr) + Math.sqrt(rl)) : 0;
      fft(re, im); out.bands.vol[i] = Math.sqrt(rms / N);
      for (const k in B) out.bands[k][i] = Math.sqrt(sum(B[k][0], B[k][1]));
      const sp = {}; let tot = 1e-12; for (const k in SP) { sp[k] = sum(SP[k][0], SP[k][1]); tot += sp[k]; }
      for (const k in SP) out.speech[k][i] = sp[k] / tot; out.speech.e[i] = out.bands.vol[i];
      out.speech.br[i] = 10 * Math.log10((sum(1000, 3000) + 1e-12) / (sum(250, 1000) + 1e-12));
      if (i % 400 === 399) await new Promise(r => setTimeout(r)); // keep the page responsive on long sounds
    }
    for (const k of ['bass', 'mid', 'high', 'vol']) { const p = pct(out.bands[k], 0.98) || 1; for (let i = 0; i < n; i++) out.bands[k][i] = Math.min(1, out.bands[k][i] / p); }
    { const e = out.speech.e, p = pct(e, 0.95) || 1; for (let i = 0; i < n; i++) e[i] = Math.min(1, e[i] / p); }
    // two-way measures, around the sound's own middle (quiet moments: 0, the rest spot)
    const loud = i => out.bands.vol[i] > 0.06, med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
    { const vs = []; for (let i = 0; i < n; i++) if (f0[i] > 0 && loud(i)) vs.push(Math.log2(f0[i])); const m = med(vs);
      for (let i = 0; i < n; i++) out.bands.pitch[i] = f0[i] > 0 && loud(i) ? U.clamp(12 * (Math.log2(f0[i]) - m) / 7, -1, 1) : 0; } // 7 semitones = all the way
    { const vs = []; for (let i = 0; i < n; i++) if (loud(i)) vs.push(out.speech.br[i]); const s2 = vs.slice().sort((x, y) => x - y), m = med(vs), w = Math.max(3, ((s2[Math.floor(s2.length * 0.9)] ?? 0) - (s2[Math.floor(s2.length * 0.1)] ?? 0)) / 2);
      for (let i = 0; i < n; i++) out.bands.bright[i] = loud(i) ? U.clamp((out.speech.br[i] - m) / w, -1, 1) : 0; }
    for (let i = 0; i < n; i++) out.bands.pan[i] = loud(i) ? U.clamp(panR[i] * 2, -1, 1) : 0;
    if (cache.size > 6) cache.clear(); cache.set(key, out); return out;
  }

  /** Measures that go both ways (-1…1 around the middle) rather than 0…1. */
  const BOTH = new Set(['pitch', 'bright', 'pan']);
  /** A band as a motion curve: quiet parts left out (gate), stronger or weaker (amt), smoothed (rises fast, falls slower).
      Two-way measures are smoothed evenly and gated around 0. */
  function envelope(an, band, { amt = 1, smooth = 0.3, gate = 0.05 } = {}) {
    const src = an.bands[band] || an.bands.vol, n = an.n, out = new Float32Array(n);
    if (BOTH.has(band)) { const a = Math.exp(-an.dt / (0.012 + smooth * 0.25)); let y = 0;
      for (let i = 0; i < n; i++) { let v = src[i], m = Math.abs(v); m = m <= gate ? 0 : (m - gate) / Math.max(0.01, 1 - gate); v = U.clamp(Math.sign(v) * m * amt, -1, 1); y = a * y + (1 - a) * v; out[i] = y; }
      return out; }
    const up = Math.exp(-an.dt / (0.008 + smooth * 0.06)), down = Math.exp(-an.dt / (0.03 + smooth * 0.6));
    let y = 0; for (let i = 0; i < n; i++) { let v = src[i]; v = v <= gate ? 0 : (v - gate) / Math.max(0.01, 1 - gate); v = Math.min(1, v * amt); const a = v > y ? up : down; y = a * y + (1 - a) * v; out[i] = y; }
    return out;
  }
  /** The curve for a move: 0…1 (one way: rest → loud) or -1…1 (both ways: low ← rest → high). A 0…1 measure used both
      ways swings around its own average over [i0, i1]; a two-way one used one way goes from its low end to its high end. */
  function curve(an, st, i0, i1) {
    const env = envelope(an, st.band, st), both = st.mode === 'both';
    if (both && !BOTH.has(st.band)) {
      const part = Array.from(env.slice(i0, i1 + 1)).sort((a, b) => a - b), m = part[part.length >> 1] || 0, dev = part.map(v => Math.abs(v - m)).sort((a, b) => a - b), w = Math.max(0.05, dev[Math.floor(dev.length * 0.95)] || 0.05);
      return env.map(v => U.clamp((v - m) / w, -1, 1));
    }
    return !both && BOTH.has(st.band) ? env.map(v => (v + 1) / 2) : env;
  }
  /** Fewer points with the same shape: keeps a point where a straight line from the last one would miss by more than tol. */
  function simplify(ts, vs, tol) {
    const keep = [0], go = (a, b) => { let best = -1, bd = tol; for (let i = a + 1; i < b; i++) { const u = (ts[i] - ts[a]) / ((ts[b] - ts[a]) || 1), d = Math.abs(vs[i] - (vs[a] + (vs[b] - vs[a]) * u)); if (d > bd) { bd = d; best = i; } } if (best >= 0) { go(a, best); keep.push(best); go(best, b); } };
    go(0, ts.length - 1); keep.push(ts.length - 1); return [...new Set(keep)].sort((a, b) => a - b);
  }
  /** Main-timeline time → o's own time (where its keyframes are). */
  const localOf = (o, T) => tree.inner(o, tree.parentTime(o, T), true) - o.start;
  /** Replace o's keys of property id between lt0 and lt1 with keys (sorted { t, v, e }). */
  function putKeys(o, id, lt0, lt1, keys) {
    if (!o.tracks) o.tracks = {};
    const old = (o.tracks[id] || []).filter(k => k.t < lt0 - 1e-4 || k.t > lt1 + 1e-4);
    o.tracks[id] = old.concat(keys).sort((a, b) => a.t - b.t); if (!o.tracks[id].length) delete o.tracks[id];
  }

  // ---------- controllers that move with sound
  const BANDS = { bass: 'Bass (drums, beat)', mid: 'Melody (voices, instruments)', high: 'Highs (cymbals, hiss)', vol: 'Volume (everything)',
    pitch: 'Pitch: low ↔ high (a voice, a tune)', bright: 'Brightness: dull ↔ bright', pan: 'Stereo: left ↔ right' };
  const defaults = (c, band) => {
    const sl = SB.controls.slotsFor(c).map(s => s.k), has = k => sl.includes(k), b = band || 'bass', both = BOTH.has(b);
    return { src: (sources()[0] || {}).id || 'all', band: b, mode: both ? 'both' : 'one', amt: 1, smooth: 0.3, gate: both ? 0.02 : 0.05,
      from: 'center', to: has('top') ? 'top' : has('right') ? 'right' : sl[sl.length - 1],
      rest: has('center') ? 'center' : sl[0], low: has('left') ? 'left' : has('bottom') ? 'bottom' : sl[0], high: has('right') ? 'right' : has('top') ? 'top' : sl[sl.length - 1] };
  };
  async function bake(c) {
    const st = c.audio = Object.assign(defaults(c, c.audio && c.audio.band), c.audio || {}), C = SB.controls, both = st.mode === 'both', sl = k => C.slotOf(c, k);
    const A = both ? sl(st.rest) : sl(st.from), B = both ? sl(st.high) : sl(st.to), Lo = both ? sl(st.low) : null; if (!A || !B || (both && !Lo)) throw new Error('Pick the spots it moves between.');
    const an = await analyse(st.src), [T0, T1] = span(st.src); if (T1 <= T0) throw new Error('That sound doesn’t play in this screen.');
    const cv = curve(an, st, Math.floor(T0 * RATE), Math.min(an.n - 1, Math.ceil(T1 * RATE)));
    const fps = S.project.fps || 24, ts = [], vs = []; for (let T = T0; T <= T1 + 1e-6; T += 1 / fps) { ts.push(T); vs.push(cv[Math.min(an.n - 1, Math.round(T * RATE))] || 0); }
    const keep = simplify(ts, vs, 0.015 + st.smooth * 0.02), rx = c.rx ?? c.x, ry = c.ry ?? c.y, RX = C.RX(c), RY = C.RY(c), lt0 = localOf(c, T0), lt1 = localOf(c, T1);
    const at = w => w >= 0 ? { u: A.u + (B.u - A.u) * w, v: A.v + (B.v - A.v) * w } : { u: A.u + (Lo.u - A.u) * -w, v: A.v + (Lo.v - A.v) * -w };
    const keysX = [], keysY = []; for (const i of keep) { const lt = U.r3(localOf(c, ts[i])), p = at(vs[i]); keysX.push({ t: lt, v: U.r1(rx + p.u * RX), e: 'linear' }); keysY.push({ t: lt, v: U.r1(ry + p.v * RY), e: 'linear' }); }
    const used = [A, B, Lo].filter(Boolean); if (used.some(p => p.u !== A.u)) putKeys(c, 'x', lt0, lt1, keysX); if (used.some(p => p.v !== A.v)) putKeys(c, 'y', lt0, lt1, keysY);
    delete c._live; SB.commit(); return keep.length;
  }

  // ---------- lip sync
  /** Mouth shapes (the classic animation set). Missing ones fall back to the next in their list. */
  const SHAPES = [['rest', 'Rest (quiet)'], ['MBP', 'M B P (lips closed)'], ['AI', 'A I (wide open)'], ['E', 'E (wide, teeth)'], ['O', 'O (round)'], ['U', 'U W Q (small round)'], ['FV', 'F V (teeth on lip)'], ['L', 'L Th (tongue)'], ['etc', 'C D G K N S T… (teeth)']];
  const FALL = { rest: ['MBP', 'etc'], MBP: ['rest', 'etc'], AI: ['O', 'E', 'etc'], E: ['etc', 'AI'], O: ['U', 'AI'], U: ['O', 'MBP'], FV: ['MBP', 'etc', 'rest'], L: ['etc', 'E', 'AI'], etc: ['E', 'AI', 'rest'] };
  /** The mouth shape for each step of the animation (no words are recognized). How open the mouth is follows the voice's
      loudness (against its own syllable's peak and overall); the lips close in the dips between syllables; how bright
      the vowel is (measured against this voice's own middle) picks round (O, U), open (A I) or wide (E); hiss (s, sh, f, t)
      shows teeth. Steps follow the screen's frames: on ones at high detail, on twos, on threes at low detail; the mouth
      moves a frame ahead of the sound, as animators do, and low detail uses fewer kinds of shape. */
  function shapesOf(an, detail, fps = S.project.fps || 24) {
    const sp = an.speech, n = an.n, e = sp.e, fr = sp.fr, br = sp.br, quiet = 0.06;
    const es = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < n) { s += e[j]; c++; } es[i] = s / c; }
    const vb = []; for (let i = 0; i < n; i++) if (es[i] > quiet && fr[i] < 0.5) vb.push(br[i]); vb.sort((a, b) => a - b);
    const bm = vb.length ? vb[vb.length >> 1] : 0, bsd = vb.length > 5 ? Math.max(1, Math.sqrt(vb.reduce((a, v) => a + (v - bm) ** 2, 0) / vb.length)) : 1;
    const W = Math.round(0.25 * RATE), raw = new Array(n);
    const few = detail < 0.34 ? { etc: 'E', FV: 'MBP', U: 'O', L: 'E' } : detail < 0.67 ? { L: 'E' } : {};
    for (let i = 0; i < n; i++) {
      let s;
      if (es[i] < quiet) s = 'rest';
      else if (fr[i] > 0.55 && es[i] < 0.6) s = es[i] < 0.2 ? 'FV' : 'etc'; // hiss: s, sh, f, t
      else {
        let pk = 0; for (let j = Math.max(0, i - W); j <= Math.min(n - 1, i + W); j++) if (es[j] > pk) pk = es[j];
        const rel = es[i] / (pk + 1e-9), o = 0.55 * rel + 0.45 * Math.min(1, es[i] / 0.8), bz = (br[i] - bm) / bsd; // how open; how bright
        if (rel < 0.3) s = 'MBP'; // a dip between syllables: the lips close
        else if (o > 0.72) s = bz < -0.9 ? 'O' : 'AI';
        else if (o > 0.45) s = bz > 0.3 ? 'E' : bz < -0.9 ? 'O' : o > 0.6 ? 'AI' : 'E';
        else s = bz < -0.7 ? 'U' : 'etc';
      }
      raw[i] = few[s] || s;
    }
    const step = Math.max(1, Math.round((1 - detail) * 2) + 1), T = step / fps, lead = 1 / fps, out = [];
    for (let t = 0; t < n / RATE; t += T) {
      const a = Math.min(n - 1, Math.round((t + lead) * RATE)), b = Math.min(n, a + Math.round(T * RATE) + 1), cnt = {}; let best = raw[a], bc = 0;
      for (let k = a; k < b; k++) { const c = (cnt[raw[k]] = (cnt[raw[k]] || 0) + 1); if (c > bc) { bc = c; best = raw[k]; } }
      if (!out.length || out[out.length - 1].s !== best) out.push({ s: best, t: U.r3(t) });
    }
    return out;
  }
  /** What a target offers: its frames (a drawing) or points (a controller), and the shape tagged on each. */
  function slotsOf(t) {
    if (t.type === 'null') return (t.points || []).map((p, i) => ({ i, name: p.name || `Point ${i + 1}` }));
    return (t.frames || []).map((f, i) => ({ i, name: f.name || `Frame ${i + 1}` }));
  }
  /** First guess: the shapes in order, one per frame or point. */
  function guessMouth(t) { const m = {}; slotsOf(t).forEach((x, i) => { if (SHAPES[i]) m[i] = SHAPES[i][0]; }); return m; }
  function pick(map, shape) {
    const by = {}; for (const i in map) if (map[i] && by[map[i]] == null) by[map[i]] = +i;
    const seen = new Set(), walk = s => { if (by[s] != null) return by[s]; if (seen.has(s)) return null; seen.add(s); for (const f of FALL[s] || []) { const r = walk(f); if (r != null) return r; } return null; };
    const r = walk(shape); return r != null ? r : (by.rest ?? by.MBP ?? +Object.keys(by)[0] ?? 0);
  }
  async function lipSync(t) {
    const lip = t.lip = Object.assign({ src: (sources()[0] || {}).id || 'all', detail: 0.5 }, t.lip || {}), map = t.mouth || (t.mouth = guessMouth(t));
    if (!Object.values(map).some(Boolean)) throw new Error('Give at least one frame or point a mouth shape.');
    const an = await analyse(lip.src), [T0, T1] = span(lip.src); if (T1 <= T0) throw new Error('That sound doesn’t play in this screen.');
    const segs = shapesOf(an, lip.detail).filter(g => g.t < T1 + 1e-6), lt0 = localOf(t, T0), lt1 = localOf(t, T1);
    // the shape at the sound's start, then each change inside it
    const at = T => { let s = segs[0].s; for (const g of segs) { if (g.t <= T + 1e-6) s = g.s; else break; } return s; };
    const list = [{ T: T0, s: at(T0) }].concat(segs.filter(g => g.t > T0 + 1e-6 && g.t < T1 - 1e-6).map(g => ({ T: g.t, s: g.s })));
    const keys = []; let last = null; for (const g of list) { const idx = pick(map, g.s); if (idx === last) continue; last = idx; keys.push({ t: U.r3(localOf(t, g.T)), idx }); }
    if (t.type === 'null') {
      const C = SB.controls, rx = t.rx ?? t.x, ry = t.ry ?? t.y, pts = t.points || [];
      putKeys(t, 'x', lt0, lt1, keys.map(k => ({ t: k.t, v: U.r1(rx + ((pts[k.idx] || {}).u || 0) * C.RX(t)), e: 'hold' })));
      if (pts.some(p => p.v)) putKeys(t, 'y', lt0, lt1, keys.map(k => ({ t: k.t, v: U.r1(ry + ((pts[k.idx] || {}).v || 0) * C.RY(t)), e: 'hold' })));
      delete t._live;
    } else { t.play = 'library'; putKeys(t, 'frame', lt0, lt1, keys.map(k => ({ t: k.t, v: k.idx, e: 'hold' }))); }
    SB.commit(); return keys.length;
  }
  SB.audioScan = { analyse, envelope, curve, BOTH, bake, lipSync, shapesOf, sources, srcName, span, BANDS, SHAPES, guessMouth, slotsOf, defaults, RATE, pick };
})(window.SB);
