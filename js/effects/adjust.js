/* Adjustment layers: a layer with no picture of its own whose effects change every layer under it (like After Effects).
   Put it above the layers to change; inside a group or symbol it changes what is under it there. Its clip says when it is
   on; keyframe its opacity to fade the change in and out. Looks (Blur, Glow, Black & white, Change color, Drop shadow,
   Outline…) change the picture; moving effects (Shake, Float, Wobble, Spin…) move it, like a camera. Drawn by
   js/render/scene.js (adjustBelow). */
'use strict';
(function (SB) {
  const S = SB.state, tree = SB.tree;
  SB.types.add({
    id: 'adjust', label: 'Adjustment layer', icon: 'fx', color: '--c-fx', visual: true, frames: false, fx: true,
    bounds: () => null, draw() {},
    defaults: () => ({ frames: [] }),
    sections: o => [{ title: 'Adjustment layer', fields: [{ type: 'note', text: 'Its effects change every layer under it (in a group: the layers under it there). Add effects in the Effects tab; its opacity mixes them in. Move it up or down the layers to choose what it changes.' },
      tree.parentOf(o) ? null : { k: 'adjBg', label: '', type: 'check', text: 'Change the background too', get: x => x.adjBg !== false, set: (x, v) => { if (v) delete x.adjBg; else x.adjBg = false; }, help: ['On: the screen’s background color (or picture) changes with the layers under it.', 'Off: only the layers under it change; the background stays as it is.'] }] }],
  });
  /** Right-click: what it changes (the background too, or only the layers under it). */
  const menuItem = (o, items) => o.type === 'adjust' && SB.targets && !SB.targets.allows('adjust') ? [] : o.type !== 'adjust' || items.length > 1 || tree.parentOf(o) ? [] : [{ label: 'Adjustment changes', sub: [
    { label: 'The layers under it and the background', icon: o.adjBg !== false ? 'check' : null, run: () => { delete o.adjBg; SB.commit(); } },
    { label: 'Only the layers under it (not the background)', icon: o.adjBg === false ? 'check' : null, run: () => { o.adjBg = false; SB.commit(); } }] }];
  (function hook() { if (SB.menus) SB.menus.extra.push(menuItem); else setTimeout(hook); })(); // (the menus load after this file)
  SB.add = SB.add || {};
  /** A new adjustment layer on top (of the open symbol, or the main timeline), as long as the project, with its Effects open. */
  SB.add.adjust = () => {
    if (SB.targets && !SB.targets.allows('adjust')) { SB.targets.blocked('An adjustment layer'); return null; }
    const o = tree.make('adjust', { name: 'Adjustment ' + (tree.all().filter(x => x.type === 'adjust').length + 1), start: 0, dur: tree.ctx() ? tree.ctx().dur : S.project.duration });
    tree.add(o); tree.select([o.id]); if (SB.inspector && SB.inspector.tab) SB.inspector.tab('fx');
    SB.toast('Adjustment layer added: its effects change every layer under it. Add one from the Effects tab.'); return o;
  };
})(window.SB);
