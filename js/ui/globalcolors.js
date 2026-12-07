/* Global colors: a named palette for the whole project (S.doc.colors = [{ id, name, c }]). Use one anywhere you
   pick a color (the color panel shows them first); change it and every place in the project that uses it changes
   with it: layer colors, outlines, drawing lines and fills, pixel art, gradients, effects, keyframes, screen
   backgrounds, on every screen. A place "uses" it when it holds that exact color (its see-through is kept).
   While you drag the color, the places found when you started are the ones that change, so it never picks up
   another color it passes through.
   SB.gcolors = { list, add, change, remove, rename, count, pickerRow, section } */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, h = U.h, W = SB.w;
  const list = () => (S.doc.colors = S.doc.colors || []);
  const norm = c => (String(c || '').match(/^#[0-9a-f]{6}/i) || [''])[0].toUpperCase();
  const rx = hex => new RegExp(hex + '(?=(?:[0-9a-f]{2})?(?![0-9a-f]))', 'gi'); // #RRGGBB, alone or with its see-through (#RRGGBBAA)
  /** Everything the project holds: every screen's settings and layers, and the project-wide designs. */
  function roots() {
    if (SB.screens) SB.screens.sync();
    const scr = S.screens && S.screens.length ? S.screens : [{ proj: S.project, objects: S.objects }];
    const doc = Object.assign({}, S.doc); delete doc.colors;
    return [...scr.flatMap(s => [s.proj, s.objects]), doc];
  }
  /** [object, key, text] of every value that holds this color. */
  function places(hex) {
    hex = norm(hex); if (!hex) return []; const re = rx(hex), out = [], seen = new Set();
    const walk = v => {
      if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v);
      for (const k of Object.keys(v)) {
        if (k[0] === '_') continue; const x = v[k];
        if (typeof x === 'string') { re.lastIndex = 0; if (re.test(x)) out.push([v, k, x]); }
        else if (x && typeof x === 'object') walk(x);
      }
    };
    roots().forEach(walk); return out;
  }
  const count = hex => places(hex).length;
  const find = id => list().find(g => g.id === id);
  function add(hex, name) {
    hex = norm(hex) || '#7B5CFF'; const g = { id: 'gc' + U.uid(), name: name || `Color ${list().length + 1}`, c: hex };
    list().push(g); SB.commit(); SB.invalidate('inspector'); SB.toast(`${g.name} is a global color. Change it in the side panel (nothing selected) and everything that uses it changes.`); return g;
  }
  /** Start changing global g: returns update(hex, final) that recolors the places that used it when this began. */
  function change(g) {
    const from = norm(g.c), re = rx(from), at = places(from);
    return (hex, final) => {
      hex = norm(hex); if (!hex) return;
      for (const [obj, k, text] of at) { re.lastIndex = 0; obj[k] = text.replace(re, hex); }
      g.c = hex; for (const s of (S.screens || [])) s._thumb = null;
      SB.bump(); if (final) { SB.commit(); SB.invalidate('inspector'); }
    };
  }
  function remove(g) { S.doc.colors = list().filter(x => x !== g); SB.commit(); SB.invalidate('inspector'); SB.toast(`${g.name} is no longer global. The colors stay as they are.`); }
  function rename(g, name) { g.name = (name || '').trim() || g.name; SB.commit(); }

  /** For the color panel: the global colors first (click one to use it), and a + that makes the color you have global. */
  function pickerRow(curHex, pick) {
    const L = list(), cur = norm(curHex);
    const sws = L.map(g => h('button.sw.gsw' + (g.c === cur ? '.on' : ''), { type: 'button', style: { '--sw': g.c }, title: `${g.name} (${g.c}): a global color`, 'aria-label': 'Global color ' + g.name, onclick: () => { pick(g.c); SB.popover.close(); } }));
    const plus = h('button.sw.gadd', { type: 'button', title: L.some(g => g.c === cur) ? 'This color is already global' : `Make ${cur} a global color: change it later and everything that uses it changes`, 'aria-label': 'Make this color global', html: SB.icon('plus'),
      onclick: () => { if (!cur || L.some(g => g.c === cur)) return; add(cur); SB.popover.close(); } });
    const edit = W.iconBtn('edit', 'Edit the global colors (rename, change, remove)', () => { SB.popover.close(); open(); }, 'sm.gc-edit');
    return [h('div.cp-t.gc-t', null, h('span', null, 'Global colors', h('small', null, L.length ? '' : '  make the color you have global with +')), edit), h('div.cp-grid', null, ...sws, plus)];
  }
  /** Show the Global colors section (it lives in the panel shown with nothing selected). */
  function open() {
    if (SB.tree.selected().length) SB.tree.select([]);
    SB.fields.open.gcolors = true; SB.invalidate('inspector'); SB.fields.reveal('gcolors');
  }

  /** The project panel: every global color, to change, rename or let go. */
  function section() {
    const L = list();
    const rows = L.map(g => {
      let upd = null;
      const btn = W.colorBtn(g.c, { label: `Change ${g.name} everywhere`, noAlpha: true, input: c => { upd = upd || change(g); upd(c, false); }, change: c => { upd = upd || change(g); upd(c, true); upd = null; } });
      const name = h('input.gc-name', { type: 'text', value: g.name, 'aria-label': 'Color name' }); name.onchange = () => rename(g, name.value);
      const n = count(g.c);
      return h('div.gc-row', null, btn, name, h('small.gc-n', { title: 'Places in the project that use this color' }, n === 1 ? '1 use' : `${n} uses`),
        W.iconBtn('x', 'Stop being global (the colors stay)', () => remove(g), 'sm'));
    });
    return SB.fields.section('Global colors', [
      rows.length ? h('div.gc-list', null, ...rows) : h('p.hint', null, 'Make a color global and changing it changes it everywhere in the project, on every screen.'),
      h('div.row.btns', null, W.btn('Add a global color', e => addMenu(e.currentTarget), { cls: 'sm', icon: 'plus' })),
      rows.length ? h('p.hint', null, 'Click a color to change it everywhere it is used. In any color panel, the global colors come first; + there makes the color you have global.') : null,
    ], { key: 'gcolors', badge: L.length ? h('span.badge', null, String(L.length)) : null });
  }
  /** Add: one of the colors the project already uses (most used first), or any color. */
  function addMenu(anchor) {
    const have = new Set(list().map(g => g.c)), n = new Map();
    for (const r of roots()) (function walk(v, seen) {
      if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v);
      for (const k of Object.keys(v)) { if (k[0] === '_') continue; const x = v[k]; if (typeof x === 'string') { for (const m of x.matchAll(/#[0-9a-f]{6}(?:[0-9a-f]{2})?(?![0-9a-f])/gi)) { const c = norm(m[0]); if (!have.has(c)) n.set(c, (n.get(c) || 0) + 1); } } else if (x && typeof x === 'object') walk(x, seen); }
    })(r, new Set());
    const top = [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16);
    const r = anchor.getBoundingClientRect();
    SB.menu.open(r.left, r.bottom + 4, [{ head: 'Used in this project' }, ...top.map(([c, k]) => ({ label: `${c}  (${k} ${k === 1 ? 'use' : 'uses'})`, dot: c, run: () => add(c) })),
      top.length ? '-' : null, { label: 'A new color…', run: () => add('#7B5CFF') }].filter(Boolean));
  }

  SB.gcolors = { list, add, change, remove, rename, count, places, pickerRow, section, open };
  (SB.inspector.project = SB.inspector.project || []).push(section);
})(window.SB);
