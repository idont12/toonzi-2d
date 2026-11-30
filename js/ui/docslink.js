/* Documentation: the logo menu's "Documentation" (under Tutorials) opens docs/index.html in a new tab. sectionFor(target)
   finds the part about what is under the pointer (the timeline, the frames, a rig, a controller…). SB.docs.open(section) opens a part; section ids are docs/index.html's. */
'use strict';
(function (SB) {
  const S = SB.state, tree = SB.tree;
  const URL0 = location.protocol === 'file:' ? 'docs/index.html' : 'docs/'; // on a web server (GitHub Pages): …/toonzi-2d/docs/
  const BY_TYPE = { rig: 'rigs', null: 'controls', group: 'layers', screen: 'screens', video: 'timeline', audio: 'timeline', particles: 'particles', pixels: 'pixelart' };
  /** Which part of the docs fits what is under the pointer (or what is selected). */
  function sectionFor(target) {
    const t = target && target.closest ? target : null;
    if (t && t.closest('#framesBar')) return 'frames';
    if (t && t.closest('#ixPanel')) return 'interactive';
    if (t && t.closest('#tl, #dockTabs, #transport')) { const fx = t.closest('.fxblk, [data-fx]'); return fx ? 'fx' : 'timeline'; }
    if (S.ixMode) return 'interactive';
    const o = tree.sel();
    if (o) { if (o.mask || o.maskOf) return 'masks'; if (o.phys && o.phys.on) return 'physics'; if (BY_TYPE[o.type]) return BY_TYPE[o.type]; return 'layers'; }
    return S.tool === 'pixel' ? 'pixelart' : 'tools';
  }
  const open = sec => { const url = URL0 + (sec ? '#' + sec : ''); try { window.open(url, '_blank', 'noopener'); } catch (e) { location.href = url; } };

  // (right-click menus used to end with a Documentation item too; it was taken out in round 98: the logo menu has it, and each
  // panel's ? buttons open the right part)
  SB.docs = { open, sectionFor, url: URL0 };
})(window.SB);
