/* Right-click / long-press menus for the stage, layers, keyframes, and the File menu. */
'use strict';
(function (SB) {
  const U = SB.util, S = SB.state, TR = SB.tracks, tree = SB.tree, ops = SB.ops, h = U.h;
  const K = id => SB.keys.label(id);

  /** The main list of a layer's menu has no icons (submenus keep theirs). */
  const plain = list => list.map(it => it && typeof it === 'object' && it.icon && !it.head ? Object.assign({}, it, { icon: undefined }) : it);
  /** A layer's own picture counts for game engine exports (Unity, Godot, Rive): in-betweens per morph, poses of its animated lines. Empty: the export's setting. */
  function engineFrames(o) {
    const W = SB.w, row = (label, k, max, hint) => { const inp = h('input', { type: 'number', min: 0, max, step: 1, value: o[k] ?? '', placeholder: k === 'expMorph' ? `Default (${SB.state.project.expMorph ?? 3})` : 'Export setting', 'aria-label': label }); inp.onchange = () => { const v = inp.value.trim(); if (v === '') delete o[k]; else o[k] = U.clamp(Math.round(+v || 0), 0, max); SB.commit(); }; return W.row(label, inp, h('span.hint', null, hint)); };
    const dlg = SB.dialog.sheet([h('h2', null, `Game engine frames: ${o.name}`), h('p.sub', null, 'Unity, Godot and Rive can’t morph lines or animate brushes, so these become pictures. Set how many for this layer; leave empty to use the export dialog’s number.'),
      o.frames && o.frames.length > 1 ? row('Morph in-betweens', 'expMorph', 60, 'per morph') : null, SB.lineMotion && SB.lineMotion(o) ? row('Animated line poses', 'expLine', 48, 'per loop') : null,
      h('div.sheet-actions', null, W.btn('Done', () => dlg.close(), { cls: 'primary' }))].filter(Boolean));
  }
  function layerItems(o) { return plain(layerItemsAll(o)); }
  /** Tween to frame by frame: how long each picture holds, or how many pictures. */
  function tweenToFrames(items) {
    const W = SB.w, fps = S.project.fps; let mode = 'every', every = 2, count = 6;
    const anim = items.filter(x => Object.keys(x.tracks || {}).some(id => { const ty = TR.type(id); return (ty === 'num' || ty === 'color') && x.tracks[id].length > 1; }));
    if (!anim.length) return SB.toast('Nothing tweens here: give it two keyframes first.');
    const selKeys = [...S.selKeys].some(([, w]) => anim.includes(w.o)), body = h('div');
    const fill = () => body.replaceChildren(
      W.row('Make it', W.seg(mode, [['every', 'Hold each picture', 'Every picture stays on screen for the same number of frames'], ['count', 'A number of pictures', 'Split the tween into this many even pictures']], v => { mode = v; fill(); })),
      mode === 'every' ? W.row('Frames each', W.num(every, { min: 1, max: 60, label: 'Frames each picture holds', input: v => every = v }), h('span.hint', null, `at ${fps} fps: ${every === 1 ? 'every frame' : every === 2 ? 'on twos' : every === 3 ? 'on threes' : `on ${every}s`}`))
        : W.row('Pictures', W.num(count, { min: 1, max: 500, label: 'How many pictures', input: v => count = v })));
    fill();
    const go = () => { const n = ops.tweenToFrames(anim, mode === 'every' ? { every } : { count }); dlg.close(); SB.toast(n ? `${n === 1 ? anim[0].name : n + ' layers'} now move${n === 1 ? 's' : ''} in steps (held keys). Undo brings the smooth tween back.` : 'Nothing to change.'); };
    const dlg = SB.dialog.sheet([h('h2', null, 'Tween to frame by frame'),
      h('p.hint', null, `The smooth motion ${selKeys ? 'between the selected keyframes' : 'from the first to the last keyframe'} becomes separate pictures that each hold still, like drawn animation. Every animated value is kept, just in steps.`), body,
      h('div.sheet-actions', null, W.btn('Cancel', () => dlg.close(), { cls: 'ghost' }), W.btn('Convert', go, { cls: 'primary' }))]);
  }
  /** Bake into frames: morphs and animated lines become plain frames (SB.frames.bake). */
  function bakeFrames(o) {
    if (o.type === 'shape') return SB.toast('A shape morphs its outline: right-click it › Convert to editable path first, then bake it.');
    const W = SB.w, can = SB.frames.bakeable(o); let morph = can.morph ? 4 : 0, lines = can.lines ? 8 : 0;
    const go = () => { const r = SB.frames.bake(o, { morph, lines }); dlg.close(); if (!r) return SB.toast('Nothing to bake.'); SB.frames.shapeSync([o]); SB.commit(); SB.invalidate('frames', 'timeline', 'inspector'); SB.dirty(); SB.toast(`Baked: ${r.added} new frame${r.added === 1 ? '' : 's'}, picked with held keyframes. Undo brings the live ${can.morph ? 'morph' : 'lines'} back.`); };
    const dlg = SB.dialog.sheet([h('h2', null, 'Bake into frames'),
      h('p.hint', null, 'Turns what the app works out while playing into real frames of this drawing, each held by a Frame keyframe. It plays the same, and every frame can then be redrawn, reordered or exported to any game engine.'),
      can.morph && W.row('Morphs', W.num(morph, { min: 0, max: 60, label: 'In-between frames for each morph', input: v => morph = v }), h('span.hint', null, 'in-betweens per morph (0 keeps the morph live)')),
      can.lines && W.row('Animated lines', W.num(lines, { min: 0, max: 48, label: 'Poses in each line loop', input: v => lines = v }), h('span.hint', null, 'poses per loop, 12 a second (0 keeps them moving)')),
      h('div.sheet-actions', null, W.btn('Cancel', () => dlg.close(), { cls: 'ghost' }), W.btn('Bake', go, { cls: 'primary' }))]);
  }
  /** A vector layer (drawing, shape, text) becomes a bitmap (picture) layer in the same place: each frame is drawn into a
      picture at about twice the size it shows (sharp when it grows a little), and it keeps its id, keyframes, effects,
      frames and how they play, so bones, controllers and constraints that point at it still do. */
  const BITMAP_DROP = ['shape', 'radius', 'sides', 'fill', 'fillOn', 'stroke', 'strokeW', 'text', 'font', 'fontSize', 'color', 'bold', 'italic', 'talign', 'lh', 'ls', 'outline', 'outlineColor', 'bgOn', 'bg', 'boxW', 'boxH', 'count', 'num', 'dec', 'sep', 'pxArt', 'lnSp', 'lnAmt', 'combined', 'mouth'];
  async function toBitmap(o) {
    const def = SB.types.get(o.type), lt = tree.localTime(o), v = SB.scene.viewOf(o, lt), n = Math.max(1, (o.frames || []).length);
    if (tree.locked(o)) return SB.toast(`${o.name} is locked.`);
    const box = U.emptyBox(); let wide = (o.strokeW || 0) + (o.outline ? 12 : 0);
    for (let i = 0; i < n; i++) { const b = SB.scene.bounds(o, lt, i); if (b) { U.growBox(box, b.x0, b.y0); U.growBox(box, b.x1, b.y1); } ((o.frames[i] || {}).strokes || []).forEach(st => { wide = Math.max(wide, st.s || 0); }); }
    if (!U.boxOk(box)) return SB.toast('Nothing drawn here to turn into a picture.');
    const pad = Math.ceil(wide / 2 + 6), x0 = Math.floor(box.x0 - pad), y0 = Math.floor(box.y0 - pad), w = Math.ceil(box.x1 + pad) - x0, hh = Math.ceil(box.y1 + pad) - y0;
    const k = U.clamp(2 * U.matScale(SB.xf.world(o)), 0.25, 4096 / Math.max(w, hh)), st = SB.fx.state(v, lt, TR.transform(o, lt), { noFx: true, sc: k });
    SB.toast(`Turning ${o.name} into a picture…`); const ids = [];
    try {
      for (let i = 0; i < n; i++) {
        const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(hh * k));
        const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); const fr = o.frames[i] || { strokes: [] }, vi = o.type === 'shape' && o.frames.length > 1 && SB.frames.shapeAt ? SB.frames.shapeAt(o, i, v) : v;
        if (def.draw) def.draw.call(def, c, vi, fr, st, {}, lt); SB.strokes.draw(c, fr.strokes || [], {});
        const blob = await new Promise(r => cv.toBlob(r, 'image/png')), m = await SB.media.add(blob, `${o.name}${n > 1 ? ' ' + (i + 1) : ''}.png`, 'image'); ids.push(m.id);
      }
    } catch (e) { console.error(e); return SB.toast('Could not turn that into a picture.'); }
    // the picture's middle is at (cx, cy) of the old layer's own space: the pivot moves by that much, so it sits exactly where it was
    const cx = x0 + w / 2, cy = y0 + hh / 2, img = U.deep(o);
    BITMAP_DROP.forEach(key => delete img[key]); for (const id in img.tracks) if (!TR.TRANSFORM_SET.has(id) && id !== 'vis' && id !== 'frame' && !id.startsWith('fx:')) delete img.tracks[id];
    (img.tracks.ax || []).forEach(q => q.v = U.r1(q.v - cx)); (img.tracks.ay || []).forEach(q => q.v = U.r1(q.v - cy));
    Object.assign(img, { type: 'image', mediaId: ids[0], w, h: hh, keepAspect: true, ax: U.r1((o.ax || 0) - cx), ay: U.r1((o.ay || 0) - cy), frames: ids.map(id => ({ strokes: [], mediaId: id })) });
    if (img.name && !/bitmap/i.test(img.name)) img.name += ' (bitmap)';
    const L = tree.listOf(o); L[L.indexOf(o)] = img; tree.reindex(); tree.select([img.id]); SB.commit(); SB.invalidate();
    SB.toast(`${o.name} is a bitmap layer now${n > 1 ? ` (${n} frames, one picture each)` : ''}: same place, keyframes and effects. Undo brings the vector back.`);
  }
  function layerItemsAll(o) {
    const items = tree.selected(), many = items.length > 1, def = SB.types.get(o.type), p = tree.parentOf(o), sibs = tree.listOf(o).length > 1;
    const fxList = SB.fx.available(o);
    return [
      { head: many ? `${items.length} layers` : o.name },
      SB.targets && items.some(x => SB.targets.issues(x).length) && { label: `Remove what ${SB.targets.short()} can’t show`, icon: 'trash', run: () => { const del = []; items.forEach(x => { if (SB.targets.issues(x).length && SB.targets.fix(x) === 'delete') del.push(x); }); if (del.length) SB.ops.remove(del); SB.commit(); } },
      items.some(x => x.type === 'null') && { label: 'Reset controller', icon: 'ctrl', run: () => { const cs = items.filter(x => x.type === 'null'); cs.forEach(c => TR.setMany(c, { x: c.rx ?? c.x, y: c.ry ?? c.y })); SB.commit(); SB.toast(cs.length > 1 ? `${cs.length} controllers are back at rest.` : `${cs[0].name} is back at rest.`); } },
      !many && { label: 'Rename', run: () => SB.timeline.rename(o) },
      SB.templates && items.some(x => SB.templates.changed(x)) && { label: 'Follow the template again', title: 'Drop the changes this screen made to these layers: they take the template’s values again (their keyframes stay)', run: () => SB.templates.reset(items) },
      { label: o.tlColor ? 'Layer color…' : 'Give it a color…', run: () => SB.timeline.colorPick(many ? items : [o], SB.menu.lastXY) },
      items.some(x => x.tlColor) && { label: 'Remove its color', run: () => { items.forEach(x => delete x.tlColor); SB.commit(); } },
      o.seq && { label: 'Open the symbol', kbd: 'Double-click', run: () => tree.enter(o) },
      { label: 'Duplicate', kbd: K('dup'), run: () => ops.duplicate() },
      { label: 'Copy', icon: 'copy', sub: [{ label: 'Copy', kbd: K('copy'), run: ops.copy }, '-', { label: 'Copy as PNG picture', run: () => ops.copyAs(items, 'png') }, { label: 'Copy as SVG', run: () => ops.copyAs(items, 'svg') }] }, S.clip && { label: 'Paste', kbd: K('paste'), run: ops.paste },
      { label: 'Delete', kbd: K('del'), run: () => ops.remove() },
      !many && (o.effects || []).length && { label: 'Remove an effect', icon: 'trash', sub: [...o.effects.map(e => ({ label: (SB.effects.get(e.type) || { label: e.type }).label, run: () => { SB.fx.remove(o, e.id); SB.commit(); } })), '-', { label: 'All effects and transitions', run: () => { o.effects = []; TR.drop(o, 'fx:'); SB.commit(); } }] },
      items.some(x => Object.keys(x.tracks || {}).some(id => x.tracks[id].length > 1 && TR.type(id) !== 'bool' && TR.type(id) !== 'int')) && { label: 'Tween to frame by frame…', icon: 'frames', run: () => tweenToFrames(items) },
      !many && (o.type === 'draw' || o.type === 'shape') && o.frames && o.frames.length > 1 && { label: 'Morph style', icon: 'frames', sub: [
        { label: (o.morphMode !== 'points' ? '✓ ' : '') + 'Smart: keep the shapes', run: () => { delete o.morphMode; SB.commit(); SB.invalidate(); } },
        { label: (o.morphMode === 'points' ? '✓ ' : '') + 'By point order', run: () => { o.morphMode = 'points'; SB.commit(); SB.invalidate(); } }] },
      !many && (SB.frames.bakeable(o) || (o.type === 'shape' && o.frames && o.frames.length > 1 && (o.tracks.frame || []).some(k => k.morph))) && { label: 'Bake into frames…', icon: 'frames', run: () => bakeFrames(o) },
      tree.inRange(o) && !many && { label: 'Cut at the playhead', kbd: K('split'), run: () => ops.split(o) },
      o.parts && S.selPart && S.selPart.id === o.id && { label: 'Delete this part', kbd: 'Del', run: () => ops.removePart(o, S.selPart.i) },
      o.parts && { label: 'Join the parts into one clip', run: () => ops.joinParts(o) },
      '-',
      o.type === 'text' && { label: 'Edit text', kbd: 'Enter', run: () => SB.textEdit.start(o) },
      o.type === 'shape' && { label: 'Convert to editable path', run: () => ops.shapeToPath(o) },
      o.type === 'text' && SB.vectorize && { label: 'Convert to drawing (vector)', run: () => SB.vectorize.text(o) },
      o.type === 'pixels' && SB.pixel && SB.pixel.toVector && { label: 'Convert to vector drawing', run: () => SB.pixel.toVector(o) },
      ['draw', 'shape', 'text'].includes(o.type) && !many && { label: 'Convert to bitmap (picture)', title: 'A picture layer in the same place, with the same keyframes and effects; each frame becomes one picture', run: () => toBitmap(o) },
      o.type === 'draw' && !many && SB.warp && SB.warp.fromDrawing && { label: 'Use as a custom warp', title: 'Like Moho’s Smart Warp: the points of these lines become a warp; layers you attach bend when you drag the points', run: () => SB.warp.fromDrawing(o) },
      o.type === 'video' && !many && !(o.soundSplit && tree.find(o.soundSplit)) && { label: 'Split sound into its own layer', icon: 'audio', run: () => ops.splitSound(o) },
      (o.type === 'video' || o.type === 'audio') && !many && tree.inRange(o) && { label: SB.mediaOps.heldAt(o) ? 'Play on from here' : o.type === 'video' ? 'Hold this frame' : 'Pause here', icon: SB.mediaOps.heldAt(o) ? 'play' : 'pause', run: () => SB.mediaOps.holdHere(o, !SB.mediaOps.heldAt(o)) },
      o.type === 'group' && { label: 'Ungroup', kbd: K('ungroup'), run: () => ops.ungroup(o) },
      { label: many ? 'Group layers' : 'Put in a group', kbd: K('group'), run: () => ops.group() },
      p && p.id !== S.ctx && { label: 'Move out of group', run: () => ops.outOfGroup() },
      !o.seq && def.visual && def.render !== false && { label: many ? 'Make a symbol from these' : 'Make a symbol', kbd: K('shot'), run: () => ops.makeShot() },
      o.seq && { label: 'Symbol', sub: [{ label: 'Fit to its layers', run: () => ops.fitShot(o) }, { label: 'Line up all symbols end to end', run: () => ops.lineUpShots() }, { label: 'Turn back into layers', run: () => ops.ungroup(o) }] },
      many && { label: 'Combine into one drawing', kbd: K('join'), run: () => ops.combine() },
      !many && o.combined && { label: 'Split back into layers', run: () => ops.splitCombined(o) },
      many && { label: 'Arrange', icon: 'alC', sub: [
        { label: 'Align left', icon: 'alL', run: () => ops.align('left') }, { label: 'Align centers', icon: 'alC', run: () => ops.align('hcenter') }, { label: 'Align right', icon: 'alR', run: () => ops.align('right') }, '-',
        { label: 'Align tops', icon: 'alT', run: () => ops.align('top') }, { label: 'Align middles', icon: 'alM', run: () => ops.align('vcenter') }, { label: 'Align bottoms', icon: 'alB', run: () => ops.align('bottom') },
        items.length > 2 && '-', items.length > 2 && { label: 'Spread across evenly', icon: 'distH', run: () => ops.align('dh') }, items.length > 2 && { label: 'Spread down evenly', icon: 'distV', run: () => ops.align('dv') }, '-',
        { label: 'Bring to front', icon: 'front', run: () => ops.order('front') }, { label: 'Bring forward', icon: 'fwd', run: () => ops.order('fwd') }, { label: 'Send backward', icon: 'bwd', run: () => ops.order('bwd') }, { label: 'Send to back', icon: 'sendBack', run: () => ops.order('back') }] },
      tree.all().some(g => g.type === 'group' && !items.includes(g) && !items.some(i => tree.isDesc(g, i))) && { label: 'Move into a group…', run: () => SB.picker.start({ title: `Pick a group or symbol for ${many ? items.length + ' layers' : o.name}`, test: g => g.type === 'group' && !items.includes(g) && !items.some(i => tree.isDesc(g, i)) && !items.some(i => tree.parentOf(i) === g && items.length === 1), done: c => ops.moveInto(c.o, items) }) },
      def.visual && def.render !== false && { label: 'Flip', icon: 'flipH', sub: [{ label: 'Flip horizontally', icon: 'flipH', run: () => ops.flip('h') }, { label: 'Flip vertically', icon: 'flipV', run: () => ops.flip('v') }] },
      sibs && !many && { label: 'Order', sub: [{ label: 'Bring to front', icon: 'front', run: () => ops.order('front') }, { label: 'Bring forward', icon: 'fwd', run: () => ops.order('fwd') }, { label: 'Send backward', icon: 'bwd', run: () => ops.order('bwd') }, { label: 'Send to back', icon: 'sendBack', run: () => ops.order('back') }] },
      '-',
      !many && SB.actionStrips && SB.actionStrips.menuItem(o),
      !many && (o.type === 'draw' || o.type === 'shape') && ((o.frames && o.frames.length > 1) || (SB.lineMotion && SB.lineMotion(o))) && { label: 'Game engine frames…', run: () => engineFrames(o) },
      TR.anyKeys(o) && { label: (o.kloop ? '✓ ' : '') + 'Loop keyframes', run: () => { const on = !o.kloop, all = (S.multi.has(o.id) ? tree.selected() : [o]).filter(x => TR.anyKeys(x)); all.forEach(x => { if (on) x.kloop = true; else delete x.kloop; }); SB.commit(); SB.toast(on ? 'Its keyframes play, then start again from the first one for as long as the timeline runs. For a smooth loop, make the last keyframe the same as the first.' : 'The keyframes play once again.'); } },
      def.visual && { label: 'Animate', sub: [
        { label: 'Add keyframe', kbd: K('key'), run: () => ops.addKey() }, { label: 'Record motion', kbd: K('record'), run: () => SB.record.start() },
        { label: o.showProps ? 'Close animation properties' : 'Open animation properties', run: () => { o.showProps = !o.showProps; SB.commit(); } },
        TR.anyKeys(o) && { label: 'Clean up keyframes', run: () => { const n = TR.clean(o); SB.commit(); SB.toast(n ? `Removed ${n} keyframes.` : 'Nothing to clean up.'); } },
        TR.anyKeys(o) && { label: 'Remove all keyframes', run: () => { TR.clear(o); SB.commit(); } }] },
      def.fx && { label: 'Effects', sub: [
        ...Object.entries(SB.FX_CATS).filter(([cat]) => fxList.some(d => SB.fx.groupOf(d) === cat)).map(([cat, label]) => ({ label, sub: [...(fxList.some(d => SB.fx.groupOf(d) === cat && !SB.fx.usable(d)) ? [{ head: `Greyed out: not in ${SB.targets.short()}` }] : []), ...(fxList.some(d => SB.fx.groupOf(d) === cat && SB.fx.warned(d)) ? [{ head: `Yellow: ${SB.targets.NOT_REC} in ${SB.targets.short()}` }] : []), ...fxList.filter(d => SB.fx.groupOf(d) === cat).map(d => ({ label: d.label + (SB.fx.usable(d) && SB.fx.warned(d) ? ` (${SB.targets.NOT_REC})` : ''), cls: SB.fx.usable(d) && SB.fx.warned(d) ? 'nr' : undefined, disabled: !SB.fx.usable(d), run: () => { if (SB.fx.add(items, d.id)) SB.toast(`${d.label} added.`); } }))] })),
        '-', !many && o.effects.length && { label: 'Copy effects', run: () => { S.fxClip = U.deep(o.effects); SB.toast(`Copied ${o.effects.length} effects.`); } },
        S.fxClip && { label: many ? 'Paste effects to all' : 'Paste effects', run: () => { items.forEach(x => { if (!SB.types.get(x.type).fx) return; S.fxClip.forEach(e => { const d = SB.effects.get(e.type); if (d && !x.effects.some(y => y.type === e.type) && (!d.only || d.only.includes(x.type))) x.effects.push(Object.assign(U.deep(e), { id: U.uid() })); }); }); SB.commit(); } },
        o.effects.length && { label: 'Remove all effects', run: () => { items.forEach(x => { x.effects = []; TR.drop(x, 'fx:'); }); SB.commit(); } }] },
      SB.menus.maskItem ? SB.menus.maskItem(o, items) : null,
      ...SB.menus.extra.flatMap(f => [].concat(f(o, items))),
      '-',
      { label: S.solo ? 'Show all layers in the timeline' : 'Show only this in the timeline', run: () => { S.solo = S.solo ? null : new Set(items.map(x => x.id)); if (S.solo) { S.multi.forEach(id => { if (tree.soloOut(tree.find(id) || {})) S.multi.delete(id); }); SB.toast('The other layers are locked until you show all layers again.'); } SB.invalidate(); SB.dirty(); } },
      { label: o.hidden ? (o.type === 'audio' ? 'Unmute' : 'Show') : (o.type === 'audio' ? 'Mute' : 'Hide'), run: () => ops.setHidden(items, !o.hidden) }, // (everywhere, no keyframe)
      { label: o.locked ? 'Unlock' : 'Lock', run: () => ops.setLocked(items, !o.locked) },
      SB.types.get(o.type).visual && o.type !== 'audio' ? (() => { const TR = SB.tracks, on = TR.shown(o, tree.localTime(o)); return { label: on ? 'Disappear from here (key)' : 'Appear from here (key)', title: 'Keys Shown at the playhead: the layer disappears (or appears) from here on, in this action. Frame by frame with actions: one drawing per pose, shown when it is its turn',
        run: () => ops.setShown(items, !on) }; })() : null,
    ];
  }
  /** Frame keyframes of a drawing (frame library): morph from this key's frame to the next key's frame, over the time between them. */
  function morphItems(o, id, targets) {
    const ks = targets.map(x => [x, S.selKeys.get(x) || { o, id }]).filter(([x, r]) => r.id === 'frame' && (r.o.type === 'draw' || r.o.type === 'shape' || r.o.type === 'pixels') && r.o.play === 'library' && r.o.tracks.frame.indexOf(x) < r.o.tracks.frame.length - 1);
    if (!ks.length) return []; const on = ks.every(([x]) => x.morph), cur = on && ks.every(([x]) => x.morph === ks[0][0].morph) ? ks[0][0].morph : null;
    const set = v => { ks.forEach(([x]) => { if (v) x.morph = v; else delete x.morph; }); SB.commit(); SB.invalidate('timeline', 'inspector'); };
    return ['-', { label: (on ? '✓ ' : '') + 'Morph to the next keyframe', run: () => set(on ? null : 'smooth') },
      on && { label: 'Morph ease', sub: Object.entries(TR.EASES).filter(([e]) => !['hold', 'spline'].includes(e)).map(([e, d]) => ({ label: (cur === e ? '✓ ' : '') + d.label + (e === 'bez' ? '…' : ''), run: () => e === 'bez' ? morphCurve(ks) : set(e) })) }];
  }
  /** The curve editor on the morph of frame keyframes: it edits k.morph / k.mbz / k.mbzp (a stand-in key maps the names). */
  function morphCurve(ks) {
    const keys = ks.map(([x]) => x), [k0, r0] = ks[0], tr = r0.o.tracks.frame, nx = tr[tr.indexOf(k0) + 1], seg = nx ? [tree.mainAt(r0.o, k0.t), tree.mainAt(r0.o, nx.t)] : null;
    const MAP = { e: 'morph', bz: 'mbz', bzp: 'mbzp', ep: 'mep' }, stand = k => new Proxy(k, { get: (t, p) => p in MAP ? t[MAP[p]] : t[p], set: (t, p, v) => { t[p in MAP ? MAP[p] : p] = v; SB.dirty(); return true; }, deleteProperty: (t, p) => { delete t[p in MAP ? MAP[p] : p]; return true; } });
    if (!keys[0].morph || keys[0].morph === true) keys.forEach(k => k.morph = 'bez'); SB.curves.open(keys.map(stand), { seg });
  }
  /** Menu for keyframes: one, or every selected one (a diamond on a layer's main row selects all keys at that time). */
  function keyItems(o, id, k) {
    const many = S.selKeys.size > 1 && S.selKeys.has(k), targets = many ? [...S.selKeys.keys()] : [k];
    const typeOf = x => TR.type((S.selKeys.get(x) || { id }).id), easable = targets.filter(x => ['num', 'color'].includes(typeOf(x))), splineOk = easable.every(x => typeOf(x) === 'num');
    const cur = easable[0] && easable.every(x => x.e === easable[0].e) ? easable[0].e : null;
    return [{ head: many ? `${S.selKeys.size} keyframes` : `Keyframe at ${U.r2(o.start + k.t)}s` },
      { label: 'Go to keyframe', run: () => tree.goLocal(o, k.t + 0.0001) },
      ...(easable.length ? ['-', { label: 'Ease', sub: [...Object.entries(TR.EASES).filter(([e]) => e !== 'bez' && (splineOk || e !== 'spline')).map(([e, d]) => ({ label: (cur === e ? '✓ ' : '') + d.label, run: () => { easable.forEach(x => { x.e = e; delete x.ep; delete x.bz; delete x.bzp; }); SB.commit(); } })),
        '-', { label: (cur === 'bez' ? '✓ ' : '') + 'Custom curve…', run: () => SB.curves.open(easable.map(x => [x, S.selKeys.get(x) || { o, id }])) }] },
        { label: 'Custom curve…', icon: 'curve', run: () => SB.curves.open(easable.map(x => [x, S.selKeys.get(x) || { o, id }])) }] : []),
      ...morphItems(o, id, targets),
      many && easable.length && { label: 'Tween to frame by frame…', icon: 'frames', run: () => tweenToFrames([...new Set([...S.selKeys.values()].map(w => w.o))]) },
      '-', { label: many ? 'Copy keyframes' : 'Copy keyframe', kbd: K('copy'), run: () => { if (!S.selKeys.has(k)) S.selKeys = new Map([[k, { o, id }]]); ops.copy(); } },
      S.clip && S.clip.type === 'keys' && { label: 'Paste keyframes at playhead', kbd: K('paste'), run: () => { tree.select([o.id]); ops.paste(); } },
      { label: 'Duplicate to playhead', run: () => { const lt = tree.localTime(o); targets.forEach(x => { const ref = S.selKeys.get(x) || { o, id }; TR.put(ref.o, ref.id, lt, x.v, x.e); }); SB.commit(); } },
      { label: many ? 'Delete keyframes' : 'Delete keyframe', kbd: 'Del', run: () => { if (many) ops.deleteKeys(); else { TR.remove(o, id, k); SB.commit(); } } }];
  }
  function propItems(o, id) {
    const anim = TR.animated(o, id);
    return [{ head: id.replace(/^fx:[^:]+:/, '') }, { label: anim ? 'Add or remove keyframe here' : 'Animate this', run: () => { TR.toggleKey(o, id); SB.commit(); } },
      anim && { label: 'Select all its keyframes', run: () => { S.selKeys = new Map(o.tracks[id].map(k => [k, { o, id }])); SB.invalidate('timeline'); } },
      anim && { label: 'Stop animating (keep current value)', run: () => { TR.stop(o, id); SB.commit(); } },
      anim && { label: 'All keyframes: Hold', run: () => { o.tracks[id].forEach(k => k.e = 'hold'); SB.commit(); } },
      anim && { label: 'All keyframes: Smooth', run: () => { o.tracks[id].forEach(k => k.e = 'smooth'); SB.commit(); } }];
  }

  /** The keyframe diamond near the pointer (a key at the very start of a clip sits under the trim handle). */
  /** The value-row diamond nearest a finger (within 24 px), for a long press. */
  function nearSk(row, e) { let best = null, bd = 24; row.querySelectorAll('.sk').forEach(k => { const r = k.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - e.clientX); if (d < bd) { bd = d; best = k; } }); return best; }
  function nearKey(e) { const clip = e.target.closest && (e.target.closest('.clip') || (e.touch && e.target.closest('.tl-row'))); if (!clip) return null; let best = null, bd = e.touch ? 24 : 8; clip.querySelectorAll(".kf").forEach(k => { /* a finger: a bigger reach */ const r = k.getBoundingClientRect(), d = Math.abs(r.left + r.width / 2 - e.clientX); if (d < bd) { bd = d; best = k; } }); return best; }
  // recent projects come from storage (async): the list from the last time, refreshed each time the menu opens
  let recent = []; const refreshRecent = () => SB.project.recent().then(l => { recent = l; });
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
  const recentItems = () => recent.length ? recent.map(r => ({ label: `${r.name} · ${ago(r.at)}`, run: () => SB.project.openRecent(r) })) : [{ label: 'Projects you save or open show here', disabled: true }];
  SB.ready ? refreshRecent() : setTimeout(() => SB.project && SB.project.recent && refreshRecent(), 1500);
  SB.menus = {
    extra: [], // stage 2 adds rig, physics and controller items: (o, items) => menu item
    stagePre: [], // (e, P) => menu items for something under the pointer that isn't a layer (a bone), or null
    layerItems, bakeFrames, toBitmap,
    layer(o, anchor) { const r = anchor.getBoundingClientRect(); SB.menu.open(r.left, r.bottom + 4, layerItems(o)); },
    stage(e) {
      const P = SB.view.toProj(e);
      if (S.tool === 'points' && S.selStrokes.size) return SB.menu.open(e.clientX, e.clientY, [{ head: `${S.selStrokes.size} drawing part${S.selStrokes.size > 1 ? 's' : ''}` },
        ...(SB.pathEdit.joinable() ? [{ label: 'Join the two points', icon: 'link', run: () => SB.pathEdit.joinPts('merge') }, { label: 'Connect them with a line', run: () => SB.pathEdit.joinPts('line') }, '-'] : []),
        { label: 'Order', sub: [{ label: 'Bring to front', icon: 'front', run: () => SB.tools.get('points').edit('order', 'front') }, { label: 'Bring forward', icon: 'fwd', run: () => SB.tools.get('points').edit('order', 'fwd') }, { label: 'Send backward', icon: 'bwd', run: () => SB.tools.get('points').edit('order', 'bwd') }, { label: 'Send to back', icon: 'sendBack', run: () => SB.tools.get('points').edit('order', 'back') }] }, '-', { label: 'Copy', kbd: K('copy'), run: () => ops.copyParts(false) }, { label: 'Cut', kbd: K('cut'), run: () => ops.copyParts(true) }, '-', { label: 'Make a new layer', run: ops.partsToLayer }, { label: 'Make editable path', run: () => SB.tools.get('points').edit('toPath') }, { label: 'Smooth', run: () => SB.tools.get('points').edit('smooth') }, { label: 'Flip horizontally', icon: 'flipH', run: () => SB.tools.get('points').edit('flipH') }, { label: 'Flip vertically', icon: 'flipV', run: () => SB.tools.get('points').edit('flipV') }, '-', { label: 'Delete', kbd: 'Del', run: () => SB.tools.get('points').edit('delete') }]);
      if (S.tool === 'pen' && S.pen) return SB.tools.get('pen').finish();
      for (const f of SB.menus.stagePre) { const it = f(e, P); if (it) return SB.menu.open(e.clientX, e.clientY, it); } // a bone of the selected rig…
      const sel = tree.sel(), hit = sel && tree.inRange(sel) && SB.scene.inside(sel, P) ? sel : SB.select.pick(P, false);
      if (hit) { if (!S.multi.has(hit.id)) tree.select([hit.id]); return SB.menu.open(e.clientX, e.clientY, layerItems(hit)); }
      SB.menu.open(e.clientX, e.clientY, [{ head: 'Stage' }, { label: 'New drawing layer', run: () => SB.add.drawing() }, { label: 'Add text', run: () => SB.add.text() }, SB.targets && !SB.targets.allows('adjust') ? null : { label: 'Adjustment layer', icon: 'fx', title: 'Its effects change every layer under it', run: () => SB.add.adjust() }, { label: 'Add a shape', sub: Object.entries(SB.SHAPES).map(([k, v]) => ({ label: v, run: () => SB.add.shape(k) })) }, SB.particles ? { label: 'Add particles', icon: 'particles', sub: Object.entries(SB.particles.PRESETS).map(([k, p]) => ({ label: p.label, run: () => SB.add.particles(k) })) } : null, SB.add.persp ? { label: 'Add a perspective grid', icon: 'persp', sub: [1, 2, 3].map(n => ({ label: `${n}-point`, run: () => SB.add.persp(n) })) } : null,
        SB.rigLib && SB.rigLib.addItems ? { label: 'Add from the Library', icon: 'library', sub: SB.rigLib.addItems() } : null,
        S.clip && { label: 'Paste', kbd: K('paste'), run: ops.paste }, { label: 'Select all', kbd: K('all'), run: () => tree.select(tree.rootList().map(o => o.id)) }, '-',
        { label: 'Draw bones for a rig', kbd: K('tBone'), run: () => SB.tool.set('bone') }, { label: 'Human skeleton (rig)', icon: 'rig', title: 'A ready, mirrored skeleton: drag the hips and the legs bend with the feet planted', run: () => SB.rigUI.addHuman(null) }, { label: 'Add a controller', run: () => { const c = SB.controls.make(null); tree.select([c.id]); SB.commit(); } }, { label: 'New timeline controller', icon: 'ctrltl', title: 'A controller with a timeline of its own: animate anything there, then dragging its knob from one end to the other plays it', run: () => SB.controls.makeTl() }, SB.add.warp ? { label: 'Add a warp grid', icon: 'warp', title: 'A grid you bend point by point; layers attached to it bend with it', run: () => SB.add.warp(null) } : null,
        { label: 'New empty symbol', run: () => ops.newShot() }, S.ctx && { label: 'Back to the main timeline', run: () => { S.ctx = null; tree.select([]); } },
        { label: 'Add a screen', sub: [...SB.screens.SIZES.map(([k, v]) => ({ label: v, run: () => { const s = SB.screens.add(k); SB.board.focus(s, true); SB.board.fitAll(); SB.commit(); } })), ...(SB.tmplItems ? SB.tmplItems() : [])] },
        SB.templates && !SB.screens.active().from && { label: SB.screens.active().tmpl ? 'Stop being a template' : 'Save this screen as a template', icon: 'library', run: () => { const a = SB.screens.active(); if (a.tmpl) SB.templates.unmake(a); else SB.templates.make(a); } }, SB.screens.many() && { label: 'Show every screen', run: () => SB.board.fitAll() },
        '-', { label: 'Fit to screen', kbd: K('zoomFit'), run: () => SB.view.reset() }, { label: SB.screens.many() ? 'Screen settings…' : 'Project settings…', run: () => SB.settings.open('project') }]);
    },
    timeline(e) {
      // copied keyframes: paste them where you right-clicked (that time; that layer, or that value's row)
      const pasteAt = (o, prop) => { if (!S.clip || S.clip.type !== 'keys' || !SB.timeline.timeAt) return null; const t = SB.timeline.timeAt(e), n = S.clip.list.length, one = new Set(S.clip.list.map(x => x.oid)).size === 1;
        return { label: `Paste ${n} keyframe${n === 1 ? '' : 's'} here (${U.r2(t)} s)`, kbd: K('paste'), icon: 'paste', title: o && one ? `Into ${o.name}${prop ? ', this value' : ''}, the first one at ${U.r2(t)} s` : `Back to their own layers, the first one at ${U.r2(t)} s`, run: () => { if (o && one) tree.select([o.id]); ops.pasteKeys({ t, o: one ? o : null, prop }); } }; };
      const withPaste = (o, prop, items) => { const p = pasteAt(o, prop); return p ? [items[0] && items[0].head ? items[0] : null, p, '-', ...(items[0] && items[0].head ? items.slice(1) : items)].filter(Boolean) : items; };
      // an effect or transition block in an open layer's rows: its settings, preview, on/off, delete
      const fb = e.target.closest('.fxblk') || e.target.closest('.tl-row.sub[data-fx]');
      if (fb) { const o = tree.find(fb.dataset.id), fx = o && (o.effects || []).find(x => x.id === fb.dataset.fx), d = fx && SB.effects.get(fx.type); if (!fx || !d) return; if (S.sel !== o.id) tree.select([o.id]);
        return SB.menu.open(e.clientX, e.clientY, [{ head: d.label }, { label: 'Settings…', icon: 'gear', run: () => SB.fx.settings(o, fx, { x: e.clientX, y: e.clientY }) },
          SB.fx.timed(fx) ? { label: 'Preview', icon: 'play', run: () => SB.fx.preview(o, fx) } : null,
          { label: fx.on === false ? 'Turn on' : 'Turn off', icon: fx.on === false ? 'eye' : 'eyeOff', run: () => SB.fx.setOn(o, fx, fx.on === false) },
          '-', { label: 'Delete', icon: 'trash', run: () => { SB.fx.remove(o, fx.id); SB.commit(); } }]); }
      const sub = e.target.closest('.tl-row.sub');
      if (sub) { const o = tree.find(sub.dataset.id), id = sub.dataset.p, sk = e.target.closest('.sk') || (e.touch && nearSk(sub, e)); if (!o || !id) return; if (sk) { const k = o.tracks[id][+sk.dataset.ki]; if (!S.selKeys.has(k)) { S.selKeys = new Map([[k, { o, id }]]); SB.invalidate('timeline'); } return SB.menu.open(e.clientX, e.clientY, keyItems(o, id, k)); } return SB.menu.open(e.clientX, e.clientY, withPaste(o, id, propItems(o, id))); }
      const row = e.target.closest('.tl-row[data-id]'), o = row && tree.find(row.dataset.id);
      if (!o) { const p = pasteAt(null); return p ? SB.menu.open(e.clientX, e.clientY, [{ head: 'Timeline' }, p]) : undefined; } // the ruler or empty space: back to their layers
      // a diamond on the layer's own row stands for every keyframe at that time: its menu works on all of them
      const kf = e.target.closest('.kf') || nearKey(e); if (kf) { const t = +kf.dataset.kt, hit = TR.keysAt(o, t); if (!hit.length) return; const already = hit.every(([k]) => S.selKeys.has(k)); if (!already) S.selKeys = new Map(hit.map(([k, id]) => [k, { o, id }])); SB.invalidate('timeline'); return SB.menu.open(e.clientX, e.clientY, keyItems(o, hit[0][1], hit[0][0])); }
      const pc = e.target.closest('.clip[data-part]'); if (pc && +pc.dataset.part >= 0) { if (!S.multi.has(o.id)) tree.select([o.id]); S.selPart = { id: o.id, i: +pc.dataset.part }; return SB.menu.open(e.clientX, e.clientY, layerItems(o)); }
      if (!S.multi.has(o.id)) tree.select([o.id]); SB.menu.open(e.clientX, e.clientY, withPaste(o, null, layerItems(o)));
    },
    file(anchor) { refreshRecent();
      const r = anchor.getBoundingClientRect();
      SB.menu.open(r.left, r.bottom + 4, [
        { label: 'Help', icon: 'help', sub: [SB.tours ? { label: 'Tutorials…', icon: 'tour', run: () => SB.tours.open() } : null, SB.docs ? { label: 'Documentation', icon: 'book', run: () => SB.docs.open() } : null, SB.examples ? { label: 'Examples', icon: 'sparkle', sub: SB.examples.projects().map(e => ({ label: e.name, run: () => SB.examples.openProject(e) })) } : null] },
        '-', { label: 'New project', run: () => SB.project.newProject() }, { label: 'Open project…', kbd: K('open'), run: () => SB.project.openPicker() }, { label: 'Recent projects', sub: recentItems() },
        { label: 'Save project', kbd: K('save'), run: () => SB.project.save() },
        { label: 'Copy a link to this animation', run: async () => { try { const l = await SB.project.link(); await navigator.clipboard.writeText(l); SB.toast(l.length > 60000 ? `Link copied (${Math.round(l.length / 1000)} kB: long, so some chat apps may cut it; Save project makes a file instead).` : 'Link copied: it opens the editor with this animation (give it to an AI to change it, see AGENTS.md).'); } catch (e) { SB.toast('Couldn’t copy the link: ' + (e.message || e)); } } }, '-',
        { label: 'Import', icon: 'import', sub: [{ label: 'From a file…', icon: 'file', title: 'Pictures, SVG, video, sound, PSD, AI or PDF', run: () => SB.io.pick('image/*,.svg,video/*,audio/*,.psd,.ai,.pdf', true, f => SB.io.importFiles(f)) }, { label: 'From the Library…', icon: 'library', title: 'Your saved objects (masters): add one, or open and change them', run: () => SB.rigLib.open() }] }, '-',
        { label: 'Export…', run: () => SB.exporter.open() }, { label: 'Settings…', run: () => SB.settings.open() }, /* the view (Normal, Minimal, Big canvas): the View button on the top bar */
        ...(SB.desktop && SB.desktop.show() ? ['-', SB.desktop.phone() ? { label: 'Add to home screen', icon: 'phone', title: 'An app icon on your phone that opens Toonzi 2D full screen, also without the internet', run: () => SB.desktop.install() }
          : { label: 'Desktop app', icon: 'install', title: 'Install Toonzi 2D on this computer: its own window and icon, works without the internet', run: () => SB.desktop.install() }] : [])], 0, null, { cls: 'small' }); // the logo menu: a bit smaller (record voice: the tool bar; screen settings: the panel, or right-click the stage)
    },
  };
})(window.SB);
