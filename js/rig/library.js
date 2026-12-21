/* The Library: symbols (js/model/symbols.js), like Animate's. Everything here is a symbol: a group with its own time
   whose copies are linked. Search them by name and sort them with tags (entry.tags).
   Older notes, still true of how copies follow their master: Keep any layers (a character, a rig with every layer that bends with it, rides on it
   or drives it, a prop, a group…) in the project, place them in any screen, and edit the saved
   original once to change every copy.
     save       right-click › Saved objects › Save as a saved object (a rig brings its layers along)
     place      File › Saved objects… › Place here (copies keep links, o.link, to the original)
     edit       the pencil: the original opens on its own editing screen; change colors, styles,
                drawings, bones, add or delete layers, then "Save and update everywhere" updates every copy
                in every screen (each copy keeps its own animation: keyframes are never overwritten)
   The copies are instances: their drawings come from the master and can't be drawn on (the drawing tools say so and
   point at the master; double-click an instance to edit its master); each instance keeps its own animation, and its
   drawings are the same in every action. Copies keep the same links, so screens exported together to Unity or Godot are one character with
   one animation per screen. S.doc.rigs = [{ id, name, link, objects, w, h, at }] (the old name stays) */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, h = U.h, W = SB.w, tree = SB.tree, Sc = SB.screens;
  const list = () => (S.doc.rigs = S.doc.rigs || []);
  const linkAll = o => { if (!o.link) o.link = o.id; (o.children || []).forEach(linkAll); };
  const walkL = (l, fn) => { for (const o of l) { fn(o); if (o.children) walkL(o.children, fn); } };
  const keyOf = o => o.link || o.id;
  const DRAWN = new Set(['frames', 'shape', 'w', 'h', 'radius', 'sides', 'text', 'bones', 'cs', 'mediaId']); // what an instance can't change itself: its drawings, shapes, text and bones

  /** A rig and everything that belongs to it (layers bending with it or riding on it, controllers). */
  function rigSet(rig, set) {
    const all = tree.all(), has = id => !!id && set.has(tree.find(id)); set.add(rig);
    for (let grew = true; grew;) {
      grew = false;
      for (const o of all) {
        if (set.has(o)) continue;
        const b = o.bind, linked = (b && (has(b.rig) || Object.values(b.rigOf || {}).some(has))) || (o.cons || []).some(c => has(c.target)) || (o.drv || []).some(l => has(l.ctrl)) || (o.phys && has(o.phys.rig));
        const drives = [...set].some(m => (m.drv || []).some(l => l.ctrl === o.id) || (m.cons || []).some(c => c.target === o.id));
        if (linked || drives) { set.add(o); grew = true; }
      }
    }
    return set;
  }
  /** What a selection saves: the top-level layers that hold it (rigs bring their layers), in layer order. */
  function members(items) {
    const set = new Set(); for (const o of [].concat(items)) { if (o.type === 'rig') rigSet(o, set); else set.add(o); walkL([o], x => { if (x.type === 'rig') rigSet(x, set); }); }
    const tops = new Set(); for (const o of set) { let x = o; while (tree.parentOf(x) && tree.parentOf(x).id !== S.ctx) x = tree.parentOf(x); tops.add(x); }
    return tree.rootList().filter(o => tops.has(o));
  }
  const topKeys = e => new Set(e.objects.map(keyOf));
  const editing = () => { const a = Sc.active(); return a && a.editOf ? list().find(e => e.id === a.editOf) : null; };

  const L = SB.rigLib = {
    list, members, editing, rigSet: rig => rigSet(rig, new Set()),
    /** Save the selection as a new saved object. */
    save(items = tree.selected(), asGroup, nm, tags) {
      items = [].concat(items).filter(Boolean); if (!items.length) return SB.toast('Select what to save first.');
      const Y = SB.symbols, one = items.length === 1 && items[0];
      if (one && Y.isSym(one)) { const e = Y.ensure(one, nm); if (nm) e.name = nm; if (tags) e.tags = tags; SB.commit(); SB.toast(`${e.name} is in the Library.`); return e; }
      const old = L.entryOf(items[0]); if (old) { SB.toast(`${items[0].name} is already part of “${old.name}”.`); return old; }
      const tops = members(items), g = SB.ops.makeShot(tops, true); if (!g) return null; if (nm) g.name = nm;
      const e = Y.ensure(g, g.name); if (tags) e.tags = tags; SB.commit();
      SB.toast(`${g.name} is a symbol in the Library now. Place more copies from there; change one inside and every copy follows.`); return e;
    },
    /** Add to the Library, asking first: its name, and whether it goes in as one group or as the layers themselves. */
    saveDialog(items = tree.selected()) {
      items = [].concat(items).filter(Boolean); if (!items.length) return SB.toast('Select what to add to the Library first.');
      const Y = SB.symbols, old = Y.isSym(items[0]) ? Y.entryOf(items[0]) : L.entryOf(items[0]); if (old && items.length === 1) { SB.toast(`${items[0].name} is already in the Library as “${old.name}”.`); return L.open(); }
      const tops = members(items), tags = new Set();
      const name = h('input.lib-name', { type: 'text', value: tops.length === 1 ? tops[0].name : items[0].name, maxlength: 60, 'aria-label': 'Its name in the Library' });
      const tagBox = h('div.sym-tags'), drawTags = () => tagBox.replaceChildren(...Y.allTags().map(t => h('button.sym-chip' + (tags.has(t) ? '.on' : '.add'), { type: 'button', 'aria-pressed': String(tags.has(t)), onclick: () => { if (tags.has(t)) tags.delete(t); else tags.add(t); drawTags(); } }, t)),
        h('button.sym-chip.add', { type: 'button', onclick: async () => { const v = await SB.dialog.prompt('New tag', 'A word to find it by: Character, Prop, Scene…', ''); if (v && v.trim()) { tags.add(v.trim()); drawTags(); } } }, '+ New tag')); drawTags();
      const go = () => { const n = name.value.trim(); dlg.close(); L.save(items, true, n || null, [...tags]); };
      const dlg = SB.dialog.sheet([h('h2', null, 'Add to the Library'),
        h('p.sub', null, `${tops.length > 1 ? tops.length + ' layers become' : tops[0].name + ' becomes'} a symbol: one thing with its own time. Place copies anywhere; change one inside and they all change.`),
        W.row('Name', name), W.row('Tags', tagBox),
        h('div.sheet-actions', null, W.btn('Cancel', () => dlg.close(), { cls: 'ghost' }), W.btn('Add to the Library', go, { cls: 'primary', icon: 'save' }))]);
      name.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
      setTimeout(() => { name.focus(); name.select(); }, 60);
    },
    /** Put a copy in the screen you work on, with the same links. */
    place(entry) {
      const objs = U.deep(entry.objects); Sc.remapIds(objs);
      if (entry.sym) { const g = objs[0]; g.start = U.r3(Math.max(0, tree.dom.now())); tree.rootList().unshift(g); tree.reindex(); tree.select([g.id]); SB.commit(); return SB.toast(`A copy of ${entry.name}, at the playhead. Change it inside and every copy follows.`); }
      const into = tree.rootList(); objs.slice().reverse().forEach(o => into.unshift(o));
      tree.reindex(); tree.select(objs.map(o => o.id)); SB.commit();
      SB.toast(`An instance of ${entry.name}. Animate it here; edit the master to change its drawings everywhere.`);
    },
    remove(entry) { const n = entry.sym ? SB.symbols.count(entry) : 0; if (n) return SB.toast(`“${entry.name}” is used ${n === 1 ? 'once' : n + ' times'} in this project: delete those copies first (or right-click one › Ungroup).`); S.doc.rigs = list().filter(e => e !== entry); SB.commit(); return true; },
    /** Is o (or a group it is in) an instance of a master here (not on the master's own editing screen)? */
    isInstance(o) { const c = L.copyInfo(o); return !!c && !c.entry.sym; }, // a symbol's copies can be drawn on (every copy follows)
    /** A drawing tool was used on an instance: say where its drawings are edited. */
    refuse(o) { const Y = SB.symbols, g = o && Y ? Y.outer(o) : null;
      if (g && g !== o && !g.drawIn) { SB.toast(`${o.name} is inside the symbol ${g.name}: double-click the symbol to work inside it (or turn on “Draw on its layers from outside” in its settings).`); return true; }
      const c = L.copyInfo(o); if (!c || c.entry.sym) return false; SB.toast(`${o.name} is an instance of “${c.entry.name}”: its drawings come from the master. Double-click it (or right-click › Library › Edit) to change the master, and every instance follows.`); return true; },
    /** The saved object a layer (or one of its groups) is a copy of. */
    entryOf(o) { if (!o) return null; const chain = [o, ...tree.ancestors(o)].map(keyOf); return list().find(e => { const t = topKeys(e); return chain.some(k => t.has(k)); }) || null; },
    /** Is o a copy of a saved object here? { entry, top } (top: o is the copy itself, not a layer inside it). */
    copyInfo(o) { const a = Sc.active && Sc.active(); if (!o || (a && a.editOf)) return null; const e = L.entryOf(o); return e ? { entry: e, top: topKeys(e).has(keyOf(o)) } : null; },
    /** How many screens hold a copy of it. */
    uses(entry) { Sc.sync(); const t = topKeys(entry); return (S.screens || []).filter(sc => !sc.editOf) .filter(sc => { let f = false; walkL(sc.objects || [], o => { if (o.link && t.has(o.link)) f = true; }); return f; }).length; },
    /** Save this copy's changes into the saved object, then into every copy. */
    update(o) {
      const entry = L.entryOf(o); if (!entry) return L.save(o);
      const tops = members([o]); tops.forEach(linkAll); L.commitEdit(entry, U.deep(tops), entry.name);
    },
    /** Make every copy follow the saved object (base values, styles, drawings, bones; not keyframes). */
    propagate(entry, gone = new Set()) {
      if (entry.sym && SB.symbols) return SB.symbols.spread(entry, null);
      Sc.sync(); const keys = new Set(), tops = topKeys(entry); walkL(entry.objects, o => keys.add(keyOf(o))); let n = 0;
      for (const sc of S.screens || []) {
        if (sc.editOf) continue; const found = [];
        (function w(l) { for (let i = l.length - 1; i >= 0; i--) { const o = l[i]; if (o.link && gone.has(o.link)) { l.splice(i, 1); continue; } if (o.link && tops.has(o.link)) found.push([o, l]); else if (o.children) w(o.children); } })(sc.objects || []);
        if (!found.length) continue; found.reverse(); const dsts = found.map(f => f[0]), res = SB.templates.syncInto(entry.objects, dsts, null, { keys, always: DRAWN }); // an instance's drawings always come from the master
        const [first, plist] = found[0]; let at = plist.indexOf(first); res.forEach(d => { if (!dsts.includes(d)) plist.splice(at++, 0, d); }); n++;
      }
      tree.reindex(); SB.bump(); return n;
    },
    /** Store new contents for a saved object and update every copy (one undo step). */
    commitEdit(entry, objects, name) {
      const before = new Set(); walkL(entry.objects, o => before.add(keyOf(o))); objects.forEach(linkAll);
      const after = new Set(); walkL(objects, o => after.add(keyOf(o))); const gone = new Set([...before].filter(k => !after.has(k)));
      Object.assign(entry, { name: name || entry.name, objects, at: Date.now() }); const n = L.propagate(entry, gone);
      SB.commit(); SB.toast(`${entry.name} saved: its instances are updated in ${n} screen${n === 1 ? '' : 's'}. Each instance keeps its own animation.`); return n;
    },
    /** Open the saved object on its own editing screen. */
    edit(entry) {
      if (entry.sym && SB.symbols) { const here = SB.symbols.copies(entry).find(c => c.screen.id === S.scr && !c.screen.editOf); if (here) { tree.select([here.o.id]); return tree.enter(here.o); } } // a copy is here: work inside it
      const open = (S.screens || []).find(sc => sc.editOf === entry.id); // already open for editing: go to that screen, don't open another
      if (open) { if (open !== Sc.active()) { SB.board.focus(open, true); SB.view.reset(); bar(); SB.invalidate(); } return SB.toast(`“${entry.name}” is already open for editing: here it is.`); }
      if (editing()) return SB.toast('Finish the saved object you are editing first.');
      Sc.sync(); const back = Sc.active(), s = Sc.add('same'), objs = U.deep(entry.objects); Sc.remapIds(objs);
      let len = 2; walkL(objs, o => { if (o.dur && o.start != null) len = Math.max(len, o.start + o.dur); });
      s.proj = Object.assign(SB.defaultProject(), { name: back.proj.name, w: entry.w || back.proj.w, h: entry.h || back.proj.h, fps: back.proj.fps, duration: Math.min(600, len), bg: back.proj.bg, target: back.proj.target });
      s.name = `Editing: ${entry.name}`; s.objects = objs; s.editOf = entry.id; s.back = back.id;
      SB.board.focus(s, true); SB.view.reset(); SB.commit(); bar();
    },
    /** Save the editing screen into the saved object and every copy, then go back. */
    finishEdit(save) {
      const s = Sc.active(), entry = editing(); if (!s || !entry) return;
      Sc.sync(); const back = Sc.find(s.back) || S.screens.find(x => x !== s), objs = U.deep(s.objects);
      if (back) { Sc.swapTo(back); SB.view.reset(); } // leave the editing screen first, then drop it
      S.screens.splice(S.screens.indexOf(s), 1); Sc.ver++;
      if (save) L.commitEdit(entry, objs); else { SB.commit(); SB.toast('Edit cancelled.'); }
      bar(); SB.invalidate();
    },
    /** The Saved objects dialog. */
    /** A saved object as a file for the examples folder (js/io/examples.js). */
    async saveExample(e) { const file = 'examples/' + U.slug(e.name) + '.js', d = { name: e.name, link: e.link, objects: e.objects, w: e.w, h: e.h }; await SB.exporter.saveFile(file.slice(9), new Blob([SB.examples.fileText(file, d)], { type: 'text/javascript' })); SB.toast(`Put ${file.slice(9)} in the examples folder and list it in examples/index.js (kind: 'object').`); },
    open() {
      let dlg = null, q = '', tag = LIB.tag || 'all'; const sel = tree.selected(), Y = SB.symbols;
      const thumb = e => { const c = h('canvas', { width: 192, height: 132 }); requestAnimationFrame(() => { try { drawThumb(c, e); } catch (err) { /* no picture */ } }); return c; };
      const matches = e => (!q || e.name.toLowerCase().includes(q)) && (tag === 'all' || (tag === '-' ? !(e.tags || []).length : (e.tags || []).includes(tag)));
      const grid = h('div.lib-grid'), chips = h('div.lib-chips');
      const search = h('input.lib-search', { type: 'search', placeholder: 'Search by name', 'aria-label': 'Search the Library by name', oninput: () => { q = search.value.trim().toLowerCase(); fill(); } });
      const tagMenu = (e, at) => SB.menu.open(at.left, at.bottom + 4, [{ head: e.name },
        { label: 'Rename…', icon: 'label', run: async () => { const v = await SB.dialog.prompt('Rename', '', e.name); if (v && v.trim()) { e.name = v.trim(); SB.commit(); fill(); } } },
        { label: 'Tags…', icon: 'label', run: () => { const d = SB.dialog.sheet([h('h2', null, `Tags: ${e.name}`), h('p.sub', null, 'Tags sort the Library. Pick some, or make your own.'), (function box() { const b = h('div'); const draw = () => b.replaceChildren(Y.tagChips(e, () => { draw(); fill(); })); draw(); return b; })(), h('div.sheet-actions', null, W.btn('Done', () => d.close(), { cls: 'primary' }))]); } },
        { label: 'Edit', icon: 'edit', run: () => { dlg.close(); L.edit(e); } },
        SB.examples ? { label: 'Download as an example file', icon: 'export', run: () => L.saveExample(e) } : null,
        '-', { label: 'Delete from the Library', icon: 'trash', run: () => { if (L.remove(e)) fill(); } }].filter(Boolean));
      const card = e => { const n = e.sym ? Y.count(e) : L.uses(e);
        return h('div.lib-card', { title: `${e.name}: click Place to put a copy here` }, h('div.lib-pic', null, thumb(e)),
          h('div.lib-info', null, h('b', null, e.name), h('small', null, [n ? `${n} cop${n === 1 ? 'y' : 'ies'}` : 'not used', ...(e.tags || [])].join(' · '))),
          h('div.lib-acts', null, W.btn('Place', () => { dlg.close(); L.place(e); }, { cls: 'sm primary', title: 'Put a copy at the playhead' }), W.iconBtn('edit', 'Edit it (every copy follows)', () => { dlg.close(); L.edit(e); }, 'sm'), W.iconBtn('more', 'Rename, tags, delete…', ev => tagMenu(e, ev.currentTarget.getBoundingClientRect()), 'sm'))); };
      function fill() {
        const all = list().slice().sort((a, b) => (b.at || 0) - (a.at || 0)), tags = Y.allTags().filter(t => all.some(e => (e.tags || []).includes(t))), untagged = all.filter(e => !(e.tags || []).length).length, ex = SB.examples ? SB.examples.objects() : [];
        if (tag !== 'all' && tag !== 'ex' && tag !== '-' && !tags.includes(tag)) tag = 'all'; LIB.tag = tag;
        const chip = (k, label, n) => h('button.lib-chip' + (tag === k ? '.on' : ''), { type: 'button', 'aria-pressed': String(tag === k), onclick: () => { tag = k; fill(); } }, label, n != null ? h('small', null, String(n)) : null);
        chips.replaceChildren(...[chip('all', 'All', all.length), ...tags.map(t => chip(t, t, all.filter(e => (e.tags || []).includes(t)).length)), untagged && tags.length ? chip('-', 'No tag', untagged) : null, ex.length ? chip('ex', 'Examples', ex.length) : null].filter(Boolean));
        if (tag === 'ex') return grid.replaceChildren(...exCards(ex.filter(e => !q || e.name.toLowerCase().includes(q))));
        const shown = all.filter(matches);
        grid.replaceChildren(...(shown.length ? shown.map(card) : [h('p.lib-empty', null, all.length ? 'Nothing matches. Try another name or tag.' : 'Nothing here yet. Select layers and press “Add the selection”, or make a symbol (right-click › Make a symbol): it comes here by itself.')]));
      }
      /** Examples from the app's examples folder: place one, or copy it into the Library first. */
      function exCards(ex) {
        const go = async (e, how) => { try { const ent = SB.symbols.adopt(await SB.examples.objectEntry(e)), had = list().find(x => x.link === ent.link) || null, use = had || ent; if (!had) list().push(ent); SB.commit(); dlg.close();
          if (how === 'place') L.place(use); else { SB.toast(`${use.name} is in your Library.`); L.open(); } } catch (err) { SB.toast(err.message || String(err)); } };
        return ex.length ? ex.map(e => h('div.lib-card', null, h('div.lib-pic.ex', { html: SB.icon('library') }), h('div.lib-info', null, h('b', null, e.name), e.about ? h('small', null, e.about) : null),
          h('div.lib-acts', null, W.btn('Place', () => go(e, 'place'), { cls: 'sm primary' }), W.iconBtn('plus', 'Add to my Library', () => go(e, 'add'), 'sm')))) : [h('p.lib-empty', null, 'Nothing matches.')];
      }
      const addSel = sel.length ? (() => { const c = sel.length === 1 && Y.isSym(sel[0]) ? Y.entryOf(sel[0]) : null;
        return c ? null : W.btn(sel.length > 1 ? `Add the ${sel.length} selected` : `Add ${sel[0].name}`, () => { dlg.close(); L.saveDialog(sel); }, { cls: 'sm', icon: 'plus', title: 'Make the selection a symbol in the Library' }); })() : null;
      dlg = SB.dialog.sheet([h('div.lib-head', null, h('h2', null, 'Library'), h('span.spacer'), addSel), search, chips, grid, h('div.sheet-actions', null, W.btn('Done', () => dlg.close(), { cls: 'primary' }))], { size: 'mid' });
      dlg.el.classList.add('lib-sheet'); fill(); setTimeout(() => search.focus(), 60); return dlg;
    },
  };
  const LIB = {}; // the tag picked last (while the app is open)
  const countLayers = objs => { let n = 0; walkL(objs, () => n++); return n; };
  /** A small picture of a saved object, drawn by the renderer on its own copy. */
  function drawThumb(c, e) {
    const x = c.getContext('2d'), k = Math.min(c.width / (e.w || 640), c.height / (e.h || 360));
    const objs = U.deep(e.objects), keep = S.objects; let box = null;
    try { S.objects = objs; tree.reindex(); SB.stamp++; for (const o of tree.all()) { const b = SB.scene.box && SB.types.get(o.type).visual && SB.types.get(o.type).render !== false ? SB.scene.box(o) : null; if (b) box = box ? U.growBox(U.growBox(box, b.aabb.x0, b.aabb.y0), b.aabb.x1, b.aabb.y1) : b.aabb; }
      const bk = box ? Math.min(c.width / Math.max(1, box.x1 - box.x0), c.height / Math.max(1, box.y1 - box.y0)) * 0.9 : k;
      const M = box ? new DOMMatrix([bk, 0, 0, bk, c.width / 2 - (box.x0 + box.x1) / 2 * bk, c.height / 2 - (box.y0 + box.y1) / 2 * bk]) : new DOMMatrix([k, 0, 0, k, 0, 0]);
      SB.scene.renderList(x, objs, 0, M, { T: 0 }, M.a, 0); }
    finally { S.objects = keep; tree.reindex(); SB.stamp++; }
  }
  /** The bar on the stage while a saved object is open for editing. */
  function bar() {
    const wrap = U.$('#stageWrap'); if (!wrap) return; let el = U.$('#editBar'); const e = editing();
    if (!e) { if (el) el.hidden = true; return; }
    if (!el) { el = h('div.edit-bar', { id: 'editBar' }); wrap.appendChild(el); }
    el.hidden = false; el.replaceChildren(h('span', { html: SB.icon('library') }), h('span', null, h('b', null, e.name), ' · editing the master'), W.info('Change drawings, colors, styles and bones, add or delete layers. Save sends it to every instance in every screen (screens made from templates and shots too); each instance keeps its own animation.'),
      W.btn('Cancel', () => L.finishEdit(false), { cls: 'sm ghost' }), W.btn('Save and update everywhere', () => L.finishEdit(true), { cls: 'sm primary' }));
  }
  SB.on('commit', bar); SB.on('restore', bar); SB.on('select', bar);

  // ---------- where to find it
  SB.menus.extra.push((o, items) => { const def = SB.types.get(o.type); if (!def || !def.visual) return null; const ed = editing(), Y = SB.symbols;
    if (ed) return { label: 'Library', icon: 'library', sub: [{ head: `Editing “${ed.name}”` }, { label: 'Save and update everywhere', icon: 'save', run: () => L.finishEdit(true) }, { label: 'Cancel editing', run: () => L.finishEdit(false) }] };
    const sym = Y.isSym(o), e = sym ? Y.entryOf(o) : L.entryOf(o), n = e && e.sym ? Y.count(e) : 0;
    return { label: 'Library', icon: 'library', sub: [
      sym ? { head: n > 1 ? `“${e ? e.name : o.name}”: ${n} linked copies` : `“${e ? e.name : o.name}” is in the Library` } : null,
      sym ? { label: 'Make a unique symbol', icon: 'copy', title: 'This copy stops following the others: a new symbol in the Library, with its keyframes kept', run: () => Y.separate(o) } : null,
      !sym && !e ? { label: 'Add to the Library…', icon: 'save', title: 'Make it a symbol: one thing with its own time, that you can place many times', run: () => L.saveDialog(items) } : null,
      e && !e.sym ? { label: `Open the master “${e.name}” to edit it…`, icon: 'edit', run: () => L.edit(e) } : null,
      { label: 'Open the Library…', run: () => L.open() }].filter(Boolean) }; });
  /** For the stage's right-click menu: place an instance of a master. */
  L.addItems = () => { const l = list(); return [...(l.length ? l.map(e => ({ label: e.name, icon: 'library', run: () => L.place(e) })) : [{ label: 'Nothing in the Library yet', disabled: true }]), '-', { label: 'Open the Library…', run: () => L.open() }]; };
  // tags that say a layer is a copy of a saved object, in the timeline and the panel
  const tip = e => e.sym ? `Linked copies of ${e.name}: change one inside and they all change. Each keeps its own place, time and keyframes from outside.` : `An instance of the master ${e.name}. Its drawings come from the master.`;
  const nOf = e => e.sym ? SB.symbols.count(e) : 0;
  SB.timeline.extraBadges.push(o => { const c = L.copyInfo(o); if (!c || !c.top) return ''; const n = nOf(c.entry); return c.entry.sym ? (n > 1 ? `<span class="cl-badge saved" title="${U.esc(tip(c.entry))}">×${n}</span>` : '') : `<span class="cl-badge saved" title="${U.esc(tip(c.entry))}">instance of ${U.esc(c.entry.name)}</span>`; });
  if (SB.inspector) SB.inspector.badges.push(o => { const c = L.copyInfo(o); if (!c) return null; const n = nOf(c.entry); if (c.entry.sym && c.top && n < 2) return null;
    return h('span.badge.saved', { title: tip(c.entry), html: SB.icon('library') + U.esc(c.entry.sym ? (c.top ? `×${n} linked` : `In ${c.entry.name}`) : c.top ? `Instance of ${c.entry.name}` : `Part of ${c.entry.name}`) }); });
})(window.SB);
