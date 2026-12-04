/* Text objects, fonts (incl. Hebrew and any Google font), outline and highlight.
   To add a font to the picker, add it to FONTS: key: [css family, regular weight, bold weight, google spec]. */
'use strict';
(function (SB) {
  const U = SB.util;
  const FONTS = SB.FONTS = {
    lexend: ["'Lexend', system-ui, sans-serif", 500, 700, null, 'Clean'],
    hand: ["'Caveat', 'Comic Sans MS', cursive", 600, 700, 'Caveat:wght@400..700', 'Handwritten'],
    comic: ["'Bangers', Impact, sans-serif", 400, 400, 'Bangers', 'Comic'],
    serif: ["Georgia, 'Times New Roman', serif", 400, 700, null, 'Serif'],
    mono: ["'Courier New', Courier, monospace", 400, 700, null, 'Typewriter'],
    rubik: ["'Rubik', system-ui, sans-serif", 400, 700, 'Rubik:wght@300..900', 'Rubik'],
    heebo: ["'Heebo', system-ui, sans-serif", 400, 700, 'Heebo:wght@100..900', 'Heebo'],
    assistant: ["'Assistant', system-ui, sans-serif", 400, 700, 'Assistant:wght@200..800', 'Assistant'],
    secular: ["'Secular One', system-ui, sans-serif", 400, 400, 'Secular+One', 'Secular One'],
    varela: ["'Varela Round', system-ui, sans-serif", 400, 400, 'Varela+Round', 'Varela Round'],
    frank: ["'Frank Ruhl Libre', Georgia, serif", 400, 700, 'Frank+Ruhl+Libre:wght@300..900', 'Frank Ruhl'],
    suez: ["'Suez One', Georgia, serif", 400, 400, 'Suez+One', 'Suez One'],
    amatic: ["'Amatic SC', cursive", 400, 700, 'Amatic+SC:wght@400;700', 'Amatic'],
    karantina: ["'Karantina', Impact, sans-serif", 400, 700, 'Karantina:wght@300;400;700', 'Karantina'],
    alef: ["'Alef', system-ui, sans-serif", 400, 700, 'Alef:wght@400;700', 'Alef'],
  };
  SB.WEIGHTS = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };

  const loaded = new Set();
  const fontDef = key => { if (FONTS[key]) return FONTS[key]; if (key && key.startsWith('g:')) { const n = key.slice(2); return [`'${n}', system-ui, sans-serif`, 400, 700, n.replace(/ /g, '+') + ':wght@100..900', n]; } return FONTS.lexend; };
  /** Load a web font once; the stage redraws when it arrives. */
  function ensureFont(key, onFail) {
    const f = fontDef(key); if (!f[3] || loaded.has(key)) return; loaded.add(key);
    const add = (spec, retry) => {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
      l.onload = () => { const fam = f[0].split(',')[0]; Promise.all([400, 700].map(w => document.fonts.load(`${w} 40px ${fam}`))).catch(() => {}).then(() => { SB.bump(); SB.invalidate('frames'); if (onFail && !document.fonts.check(`400 40px ${fam}`)) onFail(); }); };
      l.onerror = () => { l.remove(); if (retry) add(retry, null); else if (onFail) onFail(); };
      document.head.appendChild(l);
    };
    add(f[3], key.startsWith('g:') ? f[3].split(':')[0] : null);
  }
  const fontStr = o => { const f = fontDef(o.font); if (f[3]) ensureFont(o.font); return `${o.weight || (o.bold ? f[2] : f[1])} ${o.fontSize}px ${f[0]}`; };

  /** A counting number (o.count): o.num with o.dec decimals, with or without thousands separators (o.sep). */
  const numStr = o => { const d = U.clamp(Math.round(o.dec || 0), 0, 6); return (+o.num || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: o.sep !== false }); };
  /** What the layer shows: this frame's own text, or the layer's (keyed with 'text'), with {n} as the counting number. */
  function content(o, fr) {
    let t = fr && fr.text != null ? fr.text : o.text; if (t == null) t = '';
    if (o.count) { const n = numStr(o); t = String(t).includes('{n}') ? String(t).split('{n}').join(n) : n; }
    return t;
  }
  /** Text or the number keyed: the values at the playhead (for the selection box and the editors). */
  const keyed = o => o.type === 'text' && (SB.tracks.animated(o, 'text') || (o.count && SB.tracks.animated(o, 'num')));
  const atNow = o => keyed(o) && SB.tree.find(o.id) === o ? Object.assign({}, o, { text: SB.tracks.now(o, 'text'), num: SB.tracks.now(o, 'num') }) : o;
  /** Count from a to b over dur seconds from the playhead: two keyframes on the number (and {n} in the text). */
  function makeCount(o, a = +(o.cFrom ?? 0), b = +(o.cTo ?? 100), dur = +(o.cDur ?? 2), e = o.cEase || 'easeOut') {
    const t0 = Math.max(0, SB.tree.localTime(o)), t1 = t0 + Math.max(0.05, dur), tr = (o.tracks.num || []).filter(k => k.t < t0 - 1e-3 || k.t > t1 + 1e-3);
    o.count = true; if (!String(o.text || '').includes('{n}')) o.text = '{n}';
    tr.push({ t: U.r3(t0), v: a, e }, { t: U.r3(t1), v: b, e: 'smooth' }); tr.sort((x, y) => x.t - y.t); o.tracks.num = tr; o.num = a;
    SB.commit(); SB.invalidate('inspector', 'timeline'); SB.toast(`It counts from ${a} to ${b} in ${U.r2(dur)} s. The keyframes are on the Number row.`);
  }
  /** Lines and sizes for layout. */
  function info(o, fr) {
    const txt = content(o, fr) || ' ';
    U.measureCtx.font = fontStr(o); const M = s => U.measureCtx.measureText(s).width, lh = o.fontSize * 1.22, BW = o.boxW > 0 ? o.boxW : 0;
    let lines = txt.split('\n');
    if (BW) lines = lines.flatMap(p => wrap(p, BW, M)); // a text box: lines break to fit its width
    const ws = lines.map(M);
    return BW ? { lines, ws, lh, w: BW, h: Math.max(o.boxH > 0 ? o.boxH : 0, lines.length * lh), box: true } : { lines, ws, lh, w: Math.max(1, ...ws), h: lines.length * lh };
  }
  /** One paragraph in lines no wider than W (at spaces; a word longer than a line breaks where it must). */
  function wrap(p, W, M) {
    if (M(p) <= W) return [p]; const out = []; let cur = '';
    for (const word of p.split(/(\s+)/)) {
      const t = cur + word; if (M(t.trimEnd()) <= W || !cur.trim()) { cur = t; if (M(cur.trimEnd()) <= W) continue; }
      else { out.push(cur.trimEnd()); cur = word.trimStart(); }
      while (M(cur) > W && cur.length > 1) { let k = cur.length - 1; while (k > 1 && M(cur.slice(0, k)) > W) k--; out.push(cur.slice(0, k)); cur = cur.slice(k); }
    }
    out.push(cur.trimEnd()); return out;
  }
  /** A text box resized with its handles: the box gets the new size and the letters keep theirs (like Figma). */
  function foldBox(o) {
    if (!o || o.type !== 'text' || !(o.boxW > 0)) return; const T = SB.tracks; if (['scale', 'scx', 'scy'].some(k => T.animated(o, k))) return;
    const sx = (o.scx ?? 1) * (o.scale ?? 1), sy = (o.scy ?? 1) * (o.scale ?? 1); if (Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4) return;
    const fx = Math.abs(sx), fy = Math.abs(sy); o.boxW = Math.max(8, Math.round(o.boxW * fx)); if (o.boxH > 0) o.boxH = Math.max(8, Math.round(o.boxH * fy)); o.ax = (o.ax || 0) * fx; o.ay = (o.ay || 0) * fy; o.scale = 1; o.scx = Math.sign(sx) || 1; o.scy = Math.sign(sy) || 1;
  }
  const hl = o => ({ padX: o.fontSize * (o.hlPadX ?? 45) / 100, padY: o.fontSize * (o.hlPadY ?? 27) / 100, rad: o.fontSize * (o.hlRadius ?? 40) / 100 });
  const lineLeft = (o, ti, i) => { const a = o.talign || 'center', w = ti.ws[i]; return a === 'left' ? -ti.w / 2 : a === 'right' ? ti.w / 2 - w : -w / 2; };
  const isRTL = (o, ln) => { const d = o.tdir || 'auto'; if (d !== 'auto') return d === 'rtl'; const m = /[A-Za-zÀ-ɏ]|[֐-׿؀-ۿ]/.exec(ln); return !!m && /[֐-׿؀-ۿ]/.test(m[0]); };
  const rrect = (c, x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };

  function draw(c, o, fr, st) {
    const chars = st ? st.chars : Infinity, ti = info(o, fr), fs = o.fontSize; c.font = fontStr(o); c.textAlign = 'left'; c.textBaseline = 'middle';
    if (o.bgOn) {
      const { padX, padY, rad } = hl(o), style = o.hlStyle || 'box', a0 = c.globalAlpha; c.globalAlpha = a0 * U.clamp((o.hlAlpha ?? 100) / 100, 0, 1); c.fillStyle = o.bg;
      if (style === 'box') { c.beginPath(); rrect(c, -ti.w / 2 - padX, -ti.h / 2 - padY, ti.w + padX * 2, ti.h + padY * 2, rad); c.fill(); }
      else ti.lines.forEach((ln, i) => {
        if (!ln.trim()) return; const w = ti.ws[i], y = -ti.h / 2 + ti.lh * (i + 0.5), x = lineLeft(o, ti, i); c.beginPath();
        if (style === 'underline') rrect(c, x - padX * 0.3, y + fs * 0.3, w + padX * 0.6, Math.max(2, fs * 0.08 + padY * 0.3), rad * 0.3);
        else if (style === 'marker') rrect(c, x - padX * 0.4, y - fs * 0.02, w + padX * 0.8, fs * 0.42 + padY * 0.3, rad * 0.4);
        else rrect(c, x - padX, y - ti.lh / 2 - padY * 0.5 + fs * 0.06, w + padX * 2, ti.lh + padY, rad);
        c.fill();
      });
      c.globalAlpha = a0;
    }
    const ow = fs * (o.outlineW ?? 14) / 100, over = o.outlinePos === 'over', d0 = c.direction;
    let left = chars; const tw = Math.max(1, ...ti.ws) / 2, tbox = { x0: -tw, y0: -ti.h / 2, x1: tw, y1: ti.h / 2 }, fillP = SB.paint.style(c, o.color, tbox), lineP = o.outline ? SB.paint.style(c, o.outlineColor, tbox) : null; // gradients and patterns span the whole text
    ti.lines.forEach((ln, i) => {
      let s = ln; if (left !== Infinity) { if (left <= 0) return; s = ln.slice(0, left); left -= ln.length + 1; }
      const rtl = isRTL(o, ln); c.direction = rtl ? 'rtl' : 'ltr'; c.textAlign = rtl ? 'right' : 'left';
      const y = -ti.h / 2 + ti.lh * (i + 0.5), x = lineLeft(o, ti, i) + (rtl ? ti.ws[i] : 0);
      if (o.outline && !over && ow > 0) { c.lineWidth = ow; c.strokeStyle = lineP; c.lineJoin = 'round'; c.strokeText(s, x, y); }
      c.fillStyle = fillP; c.fillText(s, x, y);
      if (o.outline && over && ow > 0) { c.lineWidth = ow / 2; c.strokeStyle = lineP; c.lineJoin = 'round'; c.strokeText(s, x, y); }
    });
    c.direction = d0 || 'ltr'; c.textAlign = 'left';
  }

  SB.text = { FONTS, fontDef, ensureFont, fontStr, info, hl, isRTL, foldBox, content, keyed, atNow, makeCount, numStr };
  SB.types.add({
    id: 'text', label: 'Text', icon: 'text', color: '--c-text', visual: true, frames: true, fx: true,
    defaults: p => ({ text: 'Your idea here', font: 'lexend', fontSize: Math.round(p.h * 0.085), color: '#24213F', bold: true, outline: false, outlineColor: '#FFFFFF', bgOn: false, bg: '#FFE680', talign: 'center', tdir: 'auto' }),
    bounds(o, fi) { const ti = info(atNow(o), o.frames[fi]), m = o.bgOn ? hl(o) : { padX: 6, padY: 6 }, px = Math.max(6, m.padX), py = Math.max(6, m.padY); return { x0: -ti.w / 2 - px, y0: -ti.h / 2 - py, x1: ti.w / 2 + px, y1: ti.h / 2 + py }; },
    draw,
    props: o => (SB.tracks.animated(o, 'text') ? [['text', 'Text']] : []).concat(o.count ? [['num', 'Number']] : []).concat([['fontSize', 'Size'], ['color', 'Color']]).concat(o.bgOn ? [['bg', 'Highlight'], ['hlPadX', 'Highlight pad X'], ['hlPadY', 'Highlight pad Y'], ['hlRadius', 'Roundness'], ['hlAlpha', 'Highlight opacity']] : []).concat(o.outline ? [['outlineColor', 'Outline'], ['outlineW', 'Outline width']] : []),
    sections(o) {
      const fr = SB.frames.current(o), own = fr && fr.text != null;
      return [{ title: 'Text', fields: [
        // the diamond keys the text: at each keyframe the words switch to new ones (Hold)
        { k: 'text', label: own ? 'Text (this frame)' : 'Text', type: 'textarea', anim: !own, get: o => (own ? fr.text : SB.tracks.now(o, 'text')), set: (o, v) => { const f = SB.frames.current(o); if (f && f.text != null) f.text = v; else SB.tracks.set(o, 'text', v); } },
        o.count ? { type: 'note', text: 'Write {n} where the number goes, for example "Score: {n}" or "{n}%".' } : null,
        o.frames.length > 1 && { label: 'This frame only', type: 'check', get: () => own, set: (o, v) => { const f = SB.frames.current(o); if (v) f.text = o.text; else delete f.text; }, rerender: true },
        { k: 'count', label: 'Count', type: 'check', text: 'A number that counts', rerender: true, set: (o, v) => { o.count = v; if (v && !String(o.text || '').includes('{n}')) o.text = '{n}'; if (v && o.num == null) o.num = 0; } },
        o.count && { k: 'num', label: 'Number', type: 'num', step: 1, anim: true },
        o.count && { k: 'dec', label: 'Decimals', type: 'num', min: 0, max: 6, step: 1, get: o => o.dec || 0, with: { k: 'sep', type: 'check', text: '1,000', get: o => o.sep !== false, set: (o, v) => { o.sep = v; } } },
        o.count && { k: 'cFrom', label: 'From', type: 'num', step: 1, get: o => o.cFrom ?? 0, with: { k: 'cTo', type: 'num', step: 1, get: o => o.cTo ?? 100 } },
        o.count && { k: 'cDur', label: 'In', type: 'num', min: 0.1, max: 600, step: 0.1, get: o => o.cDur ?? 2, with: { k: 'cEase', type: 'select', get: o => o.cEase || 'easeOut', options: { easeOut: 'Slows down at the end', linear: 'Steady', smooth: 'Smooth', easeIn: 'Speeds up' } } },
        o.count && { type: 'buttons', items: [{ label: 'Count from the playhead', icon: 'play', primary: true, run: o => makeCount(o) }] },
        { k: '_sizing', label: 'Sizing', type: 'seg', options: [['auto', 'Auto width', 'The text is as wide as its longest line'], ['box', 'Fixed box', 'Lines break to fit a box (drag its handles to resize it)']], get: o => o.boxW > 0 ? 'box' : 'auto', set: (o, v) => { if (v === 'box' && !(o.boxW > 0)) { const ti = info(o, SB.frames.current(o)); o.boxW = Math.round(ti.w + 4); o.boxH = Math.round(ti.h); } if (v === 'auto') { delete o.boxW; delete o.boxH; } }, rerender: true },
        o.boxW > 0 && { k: 'boxW', label: 'Box width', type: 'num', min: 8, max: 8000, step: 1, with: { k: 'boxH', type: 'num', min: 0, max: 8000, step: 1 } },
        { k: 'font', label: 'Font', type: 'font' },
        { k: 'weight', label: 'Weight', type: 'select', options: SB.WEIGHTS, get: o => o.weight || (o.bold ? 700 : 400), set: (o, v) => { o.weight = +v; o.bold = +v >= 600; } },
        { label: 'Layout', type: 'seg', k: 'tdir', options: [['auto', 'tAuto', 'Direction: automatic'], ['ltr', 'tLtr', 'Left to right'], ['rtl', 'tRtl', 'Right to left']], with: { type: 'seg', k: 'talign', options: [['left', 'tLeft', 'Align left'], ['center', 'tCenter', 'Center'], ['right', 'tRight', 'Align right']] } },
        { k: 'fontSize', label: 'Size', type: 'range', min: 12, max: 400, anim: true },
        { k: 'color', label: 'Color', type: 'color', anim: true },
        { k: 'outline', label: 'Outline', type: 'check', rerender: true, with: { k: 'outlineColor', type: 'color', anim: true } },
        o.outline && { k: 'outlineW', label: 'Width', type: 'range', min: 0, max: 60, anim: true },
        o.outline && { k: 'outlinePos', label: 'Position', type: 'select', options: { behind: 'Behind the letters', over: 'On top of the letters' } },
        { k: 'bgOn', label: 'Highlight', type: 'check', rerender: true, with: { k: 'bg', type: 'color', anim: true } },
        o.bgOn && { k: 'hlStyle', label: 'Style', type: 'select', options: { box: 'One box', lines: 'Box per line', marker: 'Marker', underline: 'Underline' } },
        o.bgOn && { k: 'hlPadX', label: 'Side pad', type: 'range', min: 0, max: 150, anim: true },
        o.bgOn && { k: 'hlPadY', label: 'Top pad', type: 'range', min: 0, max: 150, anim: true },
        o.bgOn && { k: 'hlRadius', label: 'Round', type: 'range', min: 0, max: 100, anim: true },
        o.bgOn && { k: 'hlAlpha', label: 'Opacity', type: 'range', min: 0, max: 100, anim: true },
      ] }];
    },
  });
})(window.SB);
