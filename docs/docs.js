/* Toonzi 2D documentation: search, the sub-topics in the contents, and the small interactive pictures (data-demo). */
'use strict';
(function () {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const esc = t => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

  // ---------- sub-topics: every section's h3 headings under its link in the contents (fold open with the arrow)
  const toc = $('#toc');
  for (const sec of $$('main section[id]')) {
    const link = toc && toc.querySelector(`a[href="#${sec.id}"]`), hs = $$('h3', sec); if (!link || !hs.length) continue;
    hs.forEach(h => { if (!h.id) { let id = sec.id + '-' + slug(h.textContent), k = 2; while (document.getElementById(id)) id = sec.id + '-' + slug(h.textContent) + '-' + k++; h.id = id; } });
    const row = document.createElement('div'); row.className = 'sec'; link.replaceWith(row); row.appendChild(link);
    const tg = document.createElement('button'); tg.className = 'sub-tg'; tg.type = 'button'; tg.setAttribute('aria-label', 'Show the topics of ' + link.textContent); row.appendChild(tg);
    const subs = document.createElement('div'); subs.className = 'subs'; hs.forEach(h => { const a = document.createElement('a'); a.href = '#' + h.id; a.textContent = h.textContent; subs.appendChild(a); }); row.after(subs);
    tg.onclick = () => row.classList.toggle('open');
  }
  // the section you're reading: its topics open, its group open
  let lastOpen = null;
  const sync = () => { const on = toc && toc.querySelector('a.on'); if (!on || on === lastOpen) return; lastOpen = on; const row = on.closest('.sec') || (on.closest('.subs') && on.closest('.subs').previousElementSibling); $$('.sec.auto', toc).forEach(r => { if (r !== row) r.classList.remove('open', 'auto'); }); if (row && !row.classList.contains('open')) row.classList.add('open', 'auto'); const g = on.closest('details.grp'); if (g) g.open = true; };
  if (toc) new MutationObserver(sync).observe(toc, { subtree: true, attributes: true, attributeFilter: ['class'] });

  // ---------- search: every section and topic, ranked by where the words are found
  const q = $('#q'), box = $('#qres');
  const docs = [];
  for (const sec of $$('main section[id]')) {
    const h2 = $('h2', sec), title = h2 ? h2.childNodes[1] ? h2.textContent.replace(/^\d+|#$/g, '').trim() : h2.textContent : sec.id;
    let cur = { id: sec.id, where: title, what: title, text: '' }; docs.push(cur);
    for (const el of Array.from(sec.children)) {
      if (el.tagName === 'H2') continue;
      if (el.tagName === 'H3') { cur = { id: el.id, where: title, what: el.textContent.trim(), text: '' }; docs.push(cur); continue; }
      if (el.classList && el.classList.contains('demo')) continue;
      cur.text += ' ' + el.textContent.replace(/\s+/g, ' ');
    }
  }
  let hits = [], sel = 0;
  function search(v) {
    const words = v.toLowerCase().split(/\s+/).filter(w => w.length > 1); if (!words.length) return [];
    return docs.map(d => { const w = d.what.toLowerCase(), t = d.text.toLowerCase(); let sc = 0; for (const x of words) { if (w.includes(x)) sc += 10; const n = t.split(x).length - 1; if (!n && !w.includes(x)) return null; sc += Math.min(n, 6); } return { d, sc }; })
      .filter(Boolean).sort((a, b) => b.sc - a.sc).slice(0, 12).map(x => x.d);
  }
  function snippet(d, words) { const t = d.text, lo = t.toLowerCase(); let i = -1; for (const w of words) { i = lo.indexOf(w); if (i >= 0) break; } if (i < 0) return esc(t.slice(0, 120)); const a = Math.max(0, i - 50); let s = (a ? '…' : '') + esc(t.slice(a, a + 150)) + '…'; for (const w of words) s = s.replace(new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); return s; }
  function show() {
    const v = q.value.trim(), words = v.toLowerCase().split(/\s+/).filter(w => w.length > 1); hits = search(v); sel = 0;
    if (!v) { box.hidden = true; return; }
    box.innerHTML = hits.length ? hits.map((d, i) => `<a href="#${d.id}" role="option" class="${i ? '' : 'on'}"><span class="where">${esc(d.where)}</span> <span class="what">${esc(d.what === d.where ? '' : d.what)}</span><span class="snip">${snippet(d, words)}</span></a>`).join('') : '<div class="none">Nothing found. Try other words.</div>';
    box.hidden = false;
  }
  function go(d) { box.hidden = true; const el = document.getElementById(d.id); if (!el) return; location.hash = d.id; const words = q.value.trim().toLowerCase().split(/\s+/).filter(w => w.length > 2); mark(el, words); }
  function mark(el, words) { // light up the words in that part for a moment
    $$('mark.hit').forEach(m => m.replaceWith(document.createTextNode(m.textContent)));
    if (!words.length) return; const re = new RegExp('(' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'i'), sec = el.closest('section') || el, nodes = [];
    const walk = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT); let n; while ((n = walk.nextNode())) if (re.test(n.nodeValue) && !n.parentNode.closest('.demo,script,style')) nodes.push(n);
    nodes.slice(0, 30).forEach(t => { const m = t.nodeValue.match(re); if (!m) return; const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length); const mk = document.createElement('mark'); mk.className = 'hit'; r.surroundContents(mk); });
    setTimeout(() => $$('mark.hit').forEach(m => m.replaceWith(document.createTextNode(m.textContent))), 6000);
  }
  if (q) {
    q.addEventListener('input', show); q.addEventListener('focus', () => { if (q.value.trim()) show(); });
    q.addEventListener('keydown', e => {
      const as = $$('a', box); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!as.length) return; as[sel] && as[sel].classList.remove('on'); sel = (sel + (e.key === 'ArrowDown' ? 1 : as.length - 1)) % as.length; as[sel].classList.add('on'); as[sel].scrollIntoView({ block: 'nearest' }); }
      else if (e.key === 'Enter') { e.preventDefault(); if (hits[sel]) { go(hits[sel]); q.blur(); } }
      else if (e.key === 'Escape') { box.hidden = true; q.blur(); }
    });
    box.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; e.preventDefault(); const d = docs.find(x => '#' + x.id === a.getAttribute('href')); if (d) go(d); });
    document.addEventListener('click', e => { if (!e.target.closest('.search')) box.hidden = true; });
    document.addEventListener('keydown', e => { if (e.key === '/' && document.activeElement !== q && !/input|textarea|select/i.test(document.activeElement.tagName)) { e.preventDefault(); q.focus(); } });
  }

  // ---------- interactive pictures
  const DEMOS = {};
  function setup(fig) {
    const cv = $('canvas', fig), ctl = $('.ctl', fig), D = DEMOS[fig.dataset.demo]; if (!cv || !D) return;
    const c = cv.getContext('2d'), st = { w: 0, h: 0, t: 0, drag: null, fig }; let raf = 0, last = 0, seen = true;
    const fit = () => { const r = cv.getBoundingClientRect(), k = devicePixelRatio || 1; cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k); st.w = r.width; st.h = r.height; c.setTransform(k, 0, 0, k, 0, 0); };
    const P = e => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', e => { if (!D.down) return; const p = P(e); if (D.down(st, p)) { cv.setPointerCapture(e.pointerId); st.drag = true; cv.style.cursor = 'grabbing'; } });
    cv.addEventListener('pointermove', e => { const p = P(e); if (st.drag && D.move) D.move(st, p); else if (D.hover) cv.style.cursor = D.hover(st, p) ? 'grab' : 'default'; });
    const up = () => { if (st.drag && D.up) D.up(st); st.drag = null; cv.style.cursor = ''; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    if (D.init) D.init(st, ctl, (label, opts, val, on) => { const wrap = document.createElement('span'); wrap.append(label ? label + ' ' : ''); opts.forEach(([k, l]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.className = k === val ? 'on' : ''; b.onclick = () => { $$('button', wrap).forEach(x => x.classList.toggle('on', x === b)); on(k); }; wrap.appendChild(b); }); ctl.appendChild(wrap); },
      (label, min, max, val, on) => { const l = document.createElement('label'); l.append(label + ' '); const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.value = val; r.oninput = () => on(+r.value); l.appendChild(r); ctl.appendChild(l); });
    if (!ctl.children.length) ctl.remove();
    new ResizeObserver(fit).observe(cv); fit();
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { seen = es[0].isIntersecting; }).observe(cv);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const tick = ts => { const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts; if (seen && st.w) { if (!reduce || st.drag) st.t += dt; c.clearRect(0, 0, st.w, st.h); D.draw(c, st, dt); } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); void raf;
  }
  const ink = () => css('--ink') || '#24213F', brand = () => css('--brand') || '#5B3DF5', line = () => css('--line') || '#E3DFF5', sub = () => css('--ink-2') || '#5E5A7C';
  const ORANGE = '#FF8A1F';
  const dot = (c, x, y, r, fill, stroke) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = 2; c.stroke(); } };

  // easing: a ball between two keyframes, with the frames it lands on
  const EASE = { smooth: u => u * u * (3 - 2 * u), linear: u => u, easeIn: u => u * u * u, easeOut: u => 1 - Math.pow(1 - u, 3), back: u => { const k = 1.70158; u -= 1; return 1 + u * u * ((k + 1) * u + k); }, bounce: u => { const n = 7.5625, d = 2.75; if (u < 1 / d) return n * u * u; if (u < 2 / d) return n * (u -= 1.5 / d) * u + 0.75; if (u < 2.5 / d) return n * (u -= 2.25 / d) * u + 0.9375; return n * (u -= 2.625 / d) * u + 0.984375; }, hold: u => u < 1 ? 0 : 1 };
  DEMOS.ease = {
    init(st, ctl, seg) { st.e = 'smooth'; seg('', [['smooth', 'Smooth'], ['linear', 'Linear'], ['easeIn', 'Speed up'], ['easeOut', 'Slow down'], ['back', 'Overshoot'], ['bounce', 'Bounce'], ['hold', 'Hold']], 'smooth', v => st.e = v); },
    draw(c, st) {
      const W = st.w, H = st.h, x0 = 60, x1 = W - 60, y = H * 0.5, f = EASE[st.e], T = 1.6, cyc = st.t % (T + 0.9), u = Math.min(1, cyc / T);
      c.strokeStyle = line(); c.lineWidth = 2; c.setLineDash([5, 6]); c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.setLineDash([]);
      for (let i = 0; i <= 24; i++) { const x = x0 + (x1 - x0) * f(i / 24); dot(c, x, y + 46, 3.5, sub()); }
      c.fillStyle = sub(); c.font = '12px Lexend, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('where it is on each frame (24 a second)', W / 2, y + 74);
      for (const [x, l] of [[x0, 'key 1'], [x1, 'key 2']]) { c.save(); c.translate(x, y - 46); c.rotate(Math.PI / 4); c.fillStyle = brand(); c.fillRect(-6, -6, 12, 12); c.restore(); c.fillStyle = sub(); c.fillText(l, x, y - 62); }
      dot(c, x0 + (x1 - x0) * f(u), y, 22, '#FF4F8B');
    },
  };
  // two-bone IK: drag the hand
  DEMOS.ik = {
    init(st, ctl, seg) { st.bend = 1; st.goal = null; seg('Bend', [['1', 'Down'], ['-1', 'Up']], '1', v => st.bend = +v); },
    geo(st) { const s = { x: st.w * 0.32, y: st.h * 0.42 }, L1 = Math.min(st.w, st.h) * 0.34, L2 = L1 * 0.9; if (!st.goal) st.goal = { x: s.x + L1 * 1.1, y: s.y + L1 * 0.5 }; return { s, L1, L2 }; },
    solve(st) { const { s, L1, L2 } = this.geo(st), g = st.goal, dx = g.x - s.x, dy = g.y - s.y, d = Math.min(Math.hypot(dx, dy), L1 + L2 - 0.01), a = Math.atan2(dy, dx), cosA = (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), A = Math.acos(Math.max(-1, Math.min(1, cosA))), a1 = a + A * st.bend; const e = { x: s.x + Math.cos(a1) * L1, y: s.y + Math.sin(a1) * L1 }, h = { x: s.x + Math.cos(a) * d, y: s.y + Math.sin(a) * d }; return { s, e, h }; },
    down(st, p) { const { h } = this.solve(st); if (Math.hypot(p.x - h.x, p.y - h.y) < 30) return true; return false; }, hover(st, p) { const { h } = this.solve(st); return Math.hypot(p.x - h.x, p.y - h.y) < 30; },
    move(st, p) { st.goal = p; },
    draw(c, st) {
      if (!st.drag && st.goal) { const { s, L1 } = this.geo(st); st.idle = (st.idle || 0); } const { s, e, h } = this.solve(st);
      const bone = (a, b, w) => { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy), nx = -dy / L * w, ny = dx / L * w; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(a.x + dx * 0.18 + nx, a.y + dy * 0.18 + ny); c.lineTo(b.x, b.y); c.lineTo(a.x + dx * 0.18 - nx, a.y + dy * 0.18 - ny); c.closePath(); c.fillStyle = 'rgba(123,92,255,.22)'; c.fill(); c.strokeStyle = brand(); c.lineWidth = 2; c.stroke(); };
      c.lineCap = 'round'; c.strokeStyle = '#FFD7A8'; c.lineWidth = 34; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(e.x, e.y); c.lineTo(h.x, h.y); c.stroke();
      bone(s, e, 12); bone(e, h, 10); dot(c, s.x, s.y, 7, '#fff', brand()); dot(c, e.x, e.y, 6, '#fff', brand());
      dot(c, h.x, h.y, 16, '#FFD7A8', ink()); dot(c, h.x, h.y, 22, null, ORANGE);
      c.fillStyle = sub(); c.font = '12px Lexend, system-ui, sans-serif'; c.textAlign = 'left'; c.fillText('drag the hand', h.x + 28, h.y + 4);
    },
  };
  // a controller in a box blending a face
  DEMOS.ctrl = {
    init(st) { st.k = { u: 0.4, v: -0.2 }; },
    box(st) { const r = Math.min(70, st.h * 0.28); return { cx: st.w * 0.78, cy: st.h * 0.5, r }; },
    down(st, p) { const b = this.box(st), kx = b.cx + st.k.u * b.r, ky = b.cy + st.k.v * b.r; return Math.hypot(p.x - kx, p.y - ky) < 22 || (Math.abs(p.x - b.cx) < b.r && Math.abs(p.y - b.cy) < b.r && (this.move(st, p), true)); },
    hover(st, p) { const b = this.box(st); return Math.abs(p.x - b.cx) < b.r + 10 && Math.abs(p.y - b.cy) < b.r + 10; },
    move(st, p) { const b = this.box(st); st.k = { u: Math.max(-1, Math.min(1, (p.x - b.cx) / b.r)), v: Math.max(-1, Math.min(1, (p.y - b.cy) / b.r)) }; },
    draw(c, st) {
      const { u, v } = st.k, b = this.box(st), fx = st.w * 0.33, fy = st.h * 0.52, R = Math.min(st.h * 0.36, st.w * 0.2);
      c.save(); c.translate(fx + u * R * 0.12, fy + v * R * 0.08); c.rotate(u * 0.12);
      dot(c, 0, 0, R, '#FFD7A8', '#3A1F2B');
      const ex = R * 0.36 + u * R * 0.1, ey = -R * 0.18 + v * R * 0.14, open = 1 - Math.max(0, v) * 0.5;
      for (const s of [-1, 1]) { c.save(); c.translate(s * R * 0.36 + u * R * 0.22, -R * 0.18 + v * R * 0.16); c.scale(1, open); dot(c, 0, 0, R * 0.17, '#fff', '#3A1F2B'); dot(c, u * R * 0.06, v * R * 0.06, R * 0.08, '#3A1F2B'); c.restore(); void ex; void ey; }
      const smile = -v; c.strokeStyle = '#3A1F2B'; c.lineWidth = 4; c.lineCap = 'round'; c.beginPath(); const mx = u * R * 0.2, my = R * 0.42 + v * R * 0.08, mw = R * 0.42; c.moveTo(mx - mw, my); c.quadraticCurveTo(mx, my + smile * R * 0.36, mx + mw, my); c.stroke();
      c.restore();
      c.strokeStyle = ORANGE; c.lineWidth = 2; c.setLineDash([5, 4]); c.strokeRect(b.cx - b.r, b.cy - b.r, b.r * 2, b.r * 2); c.setLineDash([]);
      for (const [a, bb] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) dot(c, b.cx + a * b.r, b.cy + bb * b.r, 4, ORANGE);
      dot(c, b.cx + u * b.r, b.cy + v * b.r, 13, '#fff', ORANGE); dot(c, b.cx + u * b.r, b.cy + v * b.r, 5, ORANGE);
      c.fillStyle = sub(); c.font = '12px Lexend, system-ui, sans-serif'; c.textAlign = 'center'; c.fillText('controller', b.cx, b.cy + b.r + 20);
    },
  };
  // a warp grid bending a face (Catmull-Rom across the points, as in the app)
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  DEMOS.warp = {
    init(st, ctl, seg, range) { st.n = 3; st.d = new Array(32).fill(0); st.soft = 0.5; range('Soft', 0, 100, 50, v => st.soft = v / 100); seg('', [['r', 'Reset']], '', () => st.d.fill(0)); st.d[3] = -22; st.d[2] = 14; },
    g(st) { const s = Math.min(st.h * 0.7, st.w * 0.6); return { x: st.w / 2 - s / 2, y: st.h / 2 - s / 2, s }; },
    pt(st, i) { const g = this.g(st), ix = i % 4, iy = Math.floor(i / 4); return { x: g.x + g.s * ix / 3 + st.d[i * 2], y: g.y + g.s * iy / 3 + st.d[i * 2 + 1] }; },
    at(st, x, y) { const g = this.g(st), fu = Math.max(0, Math.min(3, (x - g.x) / g.s * 3)), fv = Math.max(0, Math.min(3, (y - g.y) / g.s * 3)), i = Math.min(2, Math.floor(fu)), j = Math.min(2, Math.floor(fv)), A = (ix, iy, k) => st.d[(Math.max(0, Math.min(3, iy)) * 4 + Math.max(0, Math.min(3, ix))) * 2 + k], out = [0, 0];
      for (let k = 0; k < 2; k++) { const row = q => cr(A(i - 1, q, k), A(i, q, k), A(i + 1, q, k), A(i + 2, q, k), fu - i); out[k] = cr(row(j - 1), row(j), row(j + 1), row(j + 2), fv - j); } return [x + out[0], y + out[1]]; },
    hit(st, p) { let best = -1, bd = 18; for (let i = 0; i < 16; i++) { const q = this.pt(st, i), d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = i; } } return best; },
    hover(st, p) { return this.hit(st, p) >= 0; },
    down(st, p) { const i = this.hit(st, p); if (i < 0) return false; st.i = i; st.p0 = p; st.d0 = st.d.slice(); return true; },
    move(st, p) { const g = this.g(st), R = st.soft * g.s * 1.2, ri = { x: st.i % 4, y: Math.floor(st.i / 4) }, dx = p.x - st.p0.x, dy = p.y - st.p0.y;
      for (let j = 0; j < 16; j++) { const u = Math.hypot((j % 4 - ri.x) * g.s / 3, (Math.floor(j / 4) - ri.y) * g.s / 3) / (R || 1e-9), w = j === st.i ? 1 : R && u < 1 ? (1 - u * u) * (1 - u * u) : 0; st.d[j * 2] = st.d0[j * 2] + dx * w; st.d[j * 2 + 1] = st.d0[j * 2 + 1] + dy * w; } },
    draw(c, st) {
      const g = this.g(st), cx = g.x + g.s / 2, cy = g.y + g.s / 2, R = g.s * 0.36, M = (x, y) => this.at(st, x, y);
      const path = (pts, close) => { c.beginPath(); pts.forEach(([x, y], i) => { const [a, b] = M(x, y); i ? c.lineTo(a, b) : c.moveTo(a, b); }); if (close) c.closePath(); };
      const circle = (x, y, r) => { const p = []; for (let i = 0; i < 64; i++) { const a = i / 64 * Math.PI * 2; p.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } return p; };
      path(circle(cx, cy, R), true); c.fillStyle = '#FFD7A8'; c.fill(); c.strokeStyle = '#3A1F2B'; c.lineWidth = 4; c.stroke();
      for (const s of [-1, 1]) { path(circle(cx + s * R * 0.38, cy - R * 0.18, R * 0.12), true); c.fillStyle = '#3A1F2B'; c.fill(); }
      const sm = []; for (let i = 0; i <= 20; i++) { const t = i / 20; sm.push([cx - R * 0.45 + R * 0.9 * t, cy + R * 0.32 + Math.sin(t * Math.PI) * R * 0.22]); } path(sm, false); c.lineWidth = 4; c.lineCap = 'round'; c.stroke();
      c.strokeStyle = brand(); c.lineWidth = 1.5;
      for (let r = 0; r < 4; r++) { c.beginPath(); for (let k = 0; k < 4; k++) { const q = this.pt(st, r * 4 + k); k ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); } c.stroke(); c.beginPath(); for (let k = 0; k < 4; k++) { const q = this.pt(st, k * 4 + r); k ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); } c.stroke(); }
      for (let i = 0; i < 16; i++) { const q = this.pt(st, i); dot(c, q.x, q.y, 5.5, st.drag && st.i === i ? brand() : '#fff', brand()); }
    },
  };
  // particles: born on a point, a line, inside a circle, on a ring, in a box
  DEMOS.ptc = {
    init(st, ctl, seg, range) { st.k = 'line'; st.spread = 20; st.e = null; seg('Born on', [['point', 'Point'], ['line', 'Line'], ['circle', 'Circle'], ['ring', 'Ring'], ['box', 'Box']], 'line', v => st.k = v); range('Spread', 0, 180, 20, v => st.spread = v); },
    down(st, p) { st.e = p; return true; }, move(st, p) { st.e = p; }, hover: () => true,
    draw(c, st) {
      const e = st.e || { x: st.w / 2, y: st.h * 0.78 }, A = Math.min(st.w * 0.5, 320), rnd = (n, k) => { const s = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
      const born = n => { const a = rnd(n, 4), b = rnd(n, 5); if (st.k === 'point') return [0, 0]; if (st.k === 'line') return [(a - 0.5) * A, 0]; if (st.k === 'box') return [(a - 0.5) * A, (b - 0.5) * A * 0.35]; const r = st.k === 'ring' ? A / 4 : A / 4 * Math.sqrt(a), t = b * Math.PI * 2; return [Math.cos(t) * r, Math.sin(t) * r]; };
      c.strokeStyle = ORANGE; c.lineWidth = 1.5; c.setLineDash([5, 4]); c.beginPath();
      if (st.k === 'line') { c.moveTo(e.x - A / 2, e.y); c.lineTo(e.x + A / 2, e.y); } else if (st.k === 'box') c.rect(e.x - A / 2, e.y - A * 0.175, A, A * 0.35); else if (st.k !== 'point') c.arc(e.x, e.y, A / 4, 0, Math.PI * 2);
      c.stroke(); c.setLineDash([]);
      const rate = 60, life = 1.6, now = st.t;
      c.globalCompositeOperation = 'source-over';
      for (let n = Math.floor((now - life) * rate); n <= now * rate; n++) { if (n < 0) continue; const age = now - n / rate; if (age < 0 || age > life) continue; const [x0, y0] = born(n), ang = (-90 + st.spread * (2 * rnd(n, 3) - 1)) * Math.PI / 180, sp = 150 * (0.7 + 0.6 * rnd(n, 2)), u = age / life;
        const x = e.x + x0 + Math.cos(ang) * sp * age, y = e.y + y0 + Math.sin(ang) * sp * age + 60 * age * age; c.globalAlpha = Math.min(1, (1 - u) / 0.4); dot(c, x, y, 7 * (1 - u * 0.7), u < 0.5 ? '#FFB020' : '#FF4F8B'); }
      c.globalAlpha = 1; dot(c, e.x, e.y, 5, '#fff', ORANGE);
    },
  };
  $$('figure.demo').forEach(setup);
})();
