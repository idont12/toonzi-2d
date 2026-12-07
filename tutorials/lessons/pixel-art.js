/* Tutorial: pixel art. A pixel art screen, a house from pixel shapes (an outlined square, a filled triangle) filled with the
   Fill tool, a sky layer behind it with a dithered or halftone gradient you can edit, and a window that blinks frame by
   frame; tips on Shift, To vector and game engines (format: js/tours/tours.js). */
'use strict';
(function (SB) {
  const S = SB.state, tree = SB.tree, U = SB.util, at = SB.tours.at;
  /** The pixel layer you work on: the selected one, else the first. */
  const layer = () => { const s = tree.sel(); return s && s.type === 'pixels' ? s : tree.all().find(o => o.type === 'pixels') || null; };
  const pxLayers = () => tree.all().filter(o => o.type === 'pixels');
  const named = n => tree.all().find(o => o.type === 'pixels' && o.name === n) || null;
  const cells = (o = layer()) => { const f = o && SB.frames.current(o); return f && f.px ? Object.keys(f.px).length : 0; };
  const grads = () => { const o = layer(), f = o && SB.frames.current(o); return (f && f.pg) || []; };
  const inBar = (sel, text) => () => [...document.querySelectorAll('#ctxbar ' + sel)].find(b => b.textContent.trim().startsWith(text)) || null;
  /** A shape in the Shape button's list (or the Shape button, until the list is open). */
  const shapeBtn = name => () => [...document.querySelectorAll('.pop-grid button')].find(b => b.getAttribute('aria-label') === name && b.offsetParent) || at.tool('Shape')();
  const armed = name => S.tool === 'place' && SB.place.name() === name;
  // where things go (stage points): the house is a square (a cube from the front), the roof a triangle on it
  const house = T => { const s = T.H * 0.32, x0 = T.W * 0.5 - s / 2, y1 = T.H * 0.86; return { s, x0, y0: y1 - s, x1: x0 + s, y1 }; };
  const roof = T => { const b = house(T), e = b.s * 0.14; return [b.x0 - e, b.y0 - b.s * 0.62, b.x1 + e, b.y0 - 2]; };
  const win = T => { const b = house(T), cx = (b.x0 + b.x1) / 2; return [cx - b.s * 0.2, b.y0 + b.s * 0.2, cx + b.s * 0.2, b.y0 + b.s * 0.56]; };
  const sky = T => [T.W * 0.16, T.H * 0.06, T.W * 0.16, T.H * 0.62]; // the gradient's line
  /** "Do it for me": paint squares (stage points) on layer o (frame fi), when test(x, y, color now) says so. */
  function paint(o, test, color, fi) {
    SB.pixel.set({ on: true }); const z = SB.pixel.size(), M = SB.xf.world(o).inverse(), cs = o.cs || z.cs;
    const f = fi != null ? o.frames[fi] : SB.frames.current(o) || o.frames[0]; f.px = f.px || {};
    for (let j = 0; j < z.h; j++) for (let i = 0; i < z.w; i++) { const x = (i + 0.5) * z.cs, y = (j + 0.5) * z.cs, q = M.transformPoint(U.pt(x, y)), k = Math.floor(q.x / cs) + ',' + Math.floor(q.y / cs); if (test(x, y, f.px[k])) f.px[k] = color; }
    tree.select([o.id]); SB.commit();
  }
  const put = (kind, r, even) => { SB.pixel.set({ on: true }); SB.pixel.shapes.put(kind, { x: r[0], y: r[1] }, { x: r[2], y: r[3] }, { shiftKey: !!even }); };
  const newLayer = name => { const fresh = pxLayers().find(o => !['House', 'Sky', 'Window'].includes(o.name)); if (fresh) { fresh.name = name; tree.select([fresh.id]); SB.commit(); } return fresh; };
  const dragGrad = T => { if (grads().length) return; const g = SB.tools.get('gradient'), [x0, y0, x1, y1] = sky(T); SB.tool.set('gradient'); S.pxGradSel = null; /* a press on an active gradient's end would move it */ S.pxGStyle = 'halftone'; g.down({ x: x0, y: y0 }); g.move({ x: x1, y: y1 }); g.up({ x: x1, y: y1 }); SB.tool.drag = null; SB.dirty(); };
  const pickLayer = n => { const o = named(n); if (o) tree.select([o.id]); return o; };

  SB.tours.add({
    id: 'pixel-art', group: '3 Drawing', title: 'Pixel art', minutes: 8, level: 'Easy', duration: 2,
    blurb: 'Build a pixel house from shapes, a retro gradient sky and a blinking window.',
    desc: 'Turn the screen into pixel art, build a house from crisp pixel shapes (a square and a triangle) and fill it, give a sky layer behind it a dithered or halftone gradient you can keep changing, then make a window blink frame by frame. Tips on Shift for straight lines, vector shapes and exporting sharp for games.',
    learn: ['A pixel art screen and its size', 'Pixel shapes: a square and a triangle, Outline or Filled', 'The Fill tool inside an outline', 'A Pixel art layer for the background, behind the house', 'Pixel gradients: Normal, Dithering, Halftone', 'Animating pixel art frame by frame'],
    preview(c, t, w, h) {
      const cs = 8, cols = Math.ceil(w / cs), rows = Math.ceil(h / cs), B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], sk = ['#1D2B53', '#7E2553', '#FF77A8', '#FFCCAA'];
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const v = j / rows * 3, k = Math.min(3, Math.floor(v) + ((v % 1) > (B[(j & 3) * 4 + (i & 3)] + 0.5) / 16 ? 1 : 0)); c.fillStyle = sk[k]; c.fillRect(i * cs, j * cs, cs, cs); }
      c.fillStyle = '#008751'; c.fillRect(0, h - 3 * cs, w, 3 * cs);
      const hx = Math.round(w * 0.55 / cs) * cs, hy = h - 3 * cs - 6 * cs; c.fillStyle = '#AB5236'; c.fillRect(hx, hy, 7 * cs, 6 * cs); c.fillStyle = '#5F574F'; for (let k = 0; k < 4; k++) c.fillRect(hx - cs + k * cs, hy - (k + 1) * cs, (9 - 2 * k) * cs, cs);
      c.fillStyle = '#FFEC27'; c.fillRect(hx + 2 * cs, hy + 2 * cs, 2 * cs, 2 * cs);
      const bx = Math.round((w * 0.2 + Math.sin(t * 2) * w * 0.08) / cs) * cs, by = Math.round((h - 4 * cs - Math.abs(Math.sin(t * 4)) * 5 * cs) / cs) * cs; c.fillStyle = '#29ADFF'; c.fillRect(bx, by - cs, 2 * cs, 2 * cs);
    },
    setup() { SB.tool.set('select'); },
    steps: [
      { say: 'Let’s make pixel art: a little house under a retro sky, with a window that blinks. Everything stays on a grid of squares.' },
      { say: 'Pick the Pixel brush. It is under the Brush: right-click (or hold) the Brush button and pick Pixel brush.', key: 'tPixel', show: at.toolIn('Pixel brush', 'Brush'), allow: ['.toolgrp'], mouse: at.toolHow('Pixel brush'), task: { check: () => S.tool === 'pixel', doIt: () => SB.tool.set('pixel') } },
      { say: 'In the bar at the top, turn on Pixel art screen. Now the whole screen is made of big pixels.', show: inBar('label', 'Pixel art screen'), mouse: 'left', task: { check: () => SB.pixel.on(), hint: 'It is a check box in the bar above the stage.', doIt: () => { SB.pixel.set({ on: true }); SB.invalidate('ctxbar'); } } },
      { tip: true, free: true, say: 'The size next to it is how many pixels across the screen is. Fewer pixels: chunkier art. The Pixel art panel on the right takes any number you like.' },
      // the house: a square, a triangle on top, then fill it
      { say: 'Build the house from shapes. Click Shape in the tool bar, then Rectangle. On a pixel art screen shapes are drawn square by square, crisp.', show: shapeBtn('Rectangle'), allow: ['.pop-grid'], mouse: 'left', enter: () => { S.brush.color = '#5F574F'; },
        task: { check: () => armed('rectangle'), hint: 'Shape is in the tool bar (on a phone: in ⋯).', doIt: () => { SB.popover.close(); SB.place.shape('rect'); } } },
      { say: 'In the bar, pick Pixels: the shape is painted as squares on the Pixel art layer, so you can fill it and paint over it. (Shape layer makes a shape you can still recolor, outline or resize later.)', show: inBar('.seg button', 'Pixels'), mouse: 'left', task: { check: () => S.pxShapeTo === 'pixels', doIt: () => { S.pxShapeTo = 'pixels'; SB.invalidate('ctxbar'); } } },
      { say: 'Choose Outline in the bar: only the edge, one pixel thick. You fill it in a moment.', show: inBar('.seg button', 'Outline'), mouse: 'left', task: { check: () => S.pxShapeMode === 'outline', doIt: () => { S.pxShapeMode = 'outline'; SB.invalidate('ctxbar'); } } },
      { say: 'Draw the walls: drag from one corner of the dashed box to the other. Hold Shift for a perfect square, a cube seen from the front.', allow: ['stage'], mouse: 'drag', draw: false, keys: ['Shift'], at: T => [house(T).x0, house(T).y0], ghost: T => { const b = house(T); return [{ poly: [b.x0, b.y0, b.x1, b.y0, b.x1, b.y1, b.x0, b.y1, b.x0, b.y0] }]; },
        task: { check: () => cells() >= 20, hint: 'Press at the top-left corner of the box and let go at the bottom-right one.', doIt: T => { if (!armed('rectangle')) SB.place.shape('rect'); const b = house(T); put('rect', [b.x0, b.y0, b.x1, b.y1], true); SB.tool.set('select'); } } },
      { say: 'Now the roof: click Shape again and pick Polygon. It has three corners: a triangle.', show: shapeBtn('Polygon'), allow: ['.pop-grid'], mouse: 'left', enter: () => { const o = pxLayers()[0]; if (o && o.name !== 'House') { o.name = 'House'; SB.commit(); } S.brush.color = '#7E2553'; },
        task: { check: () => armed('polygon'), doIt: () => { SB.popover.close(); SB.place.shape('triangle'); } } },
      { say: 'Pick Filled this time, so the roof is solid.', show: inBar('.seg button', 'Filled'), mouse: 'left', task: { check: () => (S.pxShapeMode || 'fill') === 'fill', doIt: () => { S.pxShapeMode = 'fill'; SB.invalidate('ctxbar'); } } },
      { say: 'Drag the roof over the dashed triangle, from its left corner to its right corner.', allow: ['stage'], mouse: 'drag', draw: false, at: T => roof(T).slice(0, 2), enter: T => { T.data.c0 = cells(named('House')); pickLayer('House'); }, ghost: T => { const [x0, y0, x1, y1] = roof(T); return [{ poly: [x0, y1, (x0 + x1) / 2, y0, x1, y1, x0, y1] }]; },
        task: { check: T => cells(named('House')) >= (T.data.c0 || 0) + 15, hint: 'Press at the top-left of the triangle’s box and let go at its bottom-right.', doIt: T => { pickLayer('House'); put('triangle', roof(T)); SB.tool.set('select'); } } },
      { say: 'Fill the house. Pick the Fill tool.', key: 'tFill', show: at.toolIn('Fill'), allow: ['.toolgrp'], mouse: at.toolHow('Fill'), enter: () => { S.brush.color = '#FFA300'; pickLayer('House'); }, task: { check: () => S.tool === 'fill', doIt: () => SB.tool.set('fill') } },
      { say: 'Click inside the walls. The fill stays inside the outline: it fills the joined empty squares of this layer.', allow: ['stage'], mouse: 'left', at: T => { const b = house(T); return [(b.x0 + b.x1) / 2, b.y1 - b.s * 0.15]; }, enter: T => { T.data.c0 = cells(named('House')); pickLayer('House'); },
        task: { check: T => cells(named('House')) > (T.data.c0 || 0) + 30, hint: 'Click in the middle of the house.', doIt: T => { const b = house(T); SB.tools.get('fill').down({ x: (b.x0 + b.x1) / 2, y: b.y1 - b.s * 0.15 }); } } },
      { tip: true, free: true, say: 'With the Pixel brush, hold Shift while you drag (on a touch screen: turn on Straight in the bar): the line stays level or upright. Good for doors, fences and the ground.' },
      // the sky: its own layer, behind the house
      { say: 'The sky gets a layer of its own, behind the house, so you can change one without touching the other. Click Pixel art in the tool bar (with the Drawing button): it adds a new, empty Pixel art layer.', show: at.tool('Pixel art'), mouse: 'left',
        task: { check: () => pxLayers().length >= 2, hint: 'Pixel art is an Add button in the tool bar, next to Drawing (on a phone: in ⋯).', doIt: () => SB.add.pixels() } },
      { say: 'New layers go on top. In the timeline, right-click the new layer, Sky.', show: at.row('Sky'), mouse: 'right', enter: () => newLayer('Sky'),
        task: { check: () => SB.menu.isOpen(), doIt: () => { const sk = named('Sky'), r = document.getElementById('stageDoc').getBoundingClientRect(); if (sk) SB.menu.open(r.left + r.width / 2, r.top + r.height / 2, SB.menus.layerItems(sk)); } } },
      { say: 'Choose Order, then Send to back. Now the sky is behind the house. (Menu closed? Right-click Sky again.)', show: T => SB.menu.isOpen() ? at.item('Send to back', 'Order')() : at.row('Sky')(T), mouse: () => SB.menu.isOpen() ? 'left' : 'right',
        task: { check: () => { const sk = named('Sky'), hs = named('House'); return !!sk && !!hs && S.objects.indexOf(sk) > S.objects.indexOf(hs); }, doIt: () => { SB.menu.close(); const sk = named('Sky'); if (sk) { tree.select([sk.id]); SB.ops.order('back', sk); } } } },
      { say: 'Time for a gradient sky. Pick the Gradient tool: it shares a button with Fill.', key: 'tGradient', enter: () => { S.brush.color = '#1D2B53'; S.pxGrad2 = '#FF77A8'; pickLayer('Sky'); }, /* an evening sky: deep blue to pink */ show: at.toolIn('Gradient', 'Fill'), allow: ['.toolgrp'], mouse: at.toolHow('Gradient'), task: { check: () => S.tool === 'gradient', doIt: () => SB.tool.set('gradient') } },
      { say: 'Choose Halftone in the bar: dots that grow from one color into the next. Dithering is the checker kind, Normal is plain bands.', show: inBar('.seg button', 'Halftone'), mouse: 'left', task: { check: () => S.pxGStyle === 'halftone' || grads().some(g => g.style === 'halftone'), doIt: () => { S.pxGStyle = 'halftone'; SB.invalidate('ctxbar'); } } },
      { say: 'Drag down along the arrow. Sky is selected and still empty, so the gradient fills the whole screen behind the house.', allow: ['stage'], mouse: 'drag', draw: false, at: T => sky(T).slice(0, 2), ghost: T => [{ arrow: sky(T) }], enter: () => pickLayer('Sky'),
        task: { check: () => grads().length > 0, hint: 'Press at the top of the arrow and let go at its tip.', doIt: dragGrad } },
      { practice: true, free: true, say: 'It stays editable. Drag its ends or the color dots, try Dithering or more Steps, or double-click the line for a third color.', allow: ['stage', '#ctxbar'], enter: T => { T.data.g0 = JSON.stringify(grads().map(g => [g.a, g.b, g.stops, g.style, g.steps, g.type])); },
        task: { check: T => JSON.stringify(grads().map(g => [g.a, g.b, g.stops, g.style, g.steps, g.type])) !== T.data.g0, hint: 'The line with the dots is on the stage: drag its square end, or pick Dithering in the bar.', doIt: () => { const b = inBar('.seg button', 'Dithering')(); if (b) b.click(); } } },
      // animation: a window that blinks, frame by frame
      { say: 'Now animate! The window will blink. Click Pixel art in the tool bar once more: a layer for the window, in front.', show: at.tool('Pixel art'), mouse: 'left', enter: () => { S.pxGradSel = null; },
        task: { check: () => pxLayers().length >= 3, doIt: () => SB.add.pixels() } },
      { say: 'Pick the Pixel brush.', show: at.toolIn('Pixel brush', 'Brush'), allow: ['.toolgrp'], mouse: at.toolHow('Pixel brush'), enter: () => { newLayer('Window'); S.brush.color = '#FFEC27'; S.pxMode = 'draw'; S.pxSize = 2; },
        task: { check: () => S.tool === 'pixel', doIt: () => SB.tool.set('pixel') } },
      { say: 'Frame 1: paint a lit window, yellow, inside the dashed square.', allow: ['stage'], mouse: 'drag', draw: true, at: T => { const r = win(T); return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; }, ghost: T => { const [x0, y0, x1, y1] = win(T); return [{ poly: [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0], label: 'Frame 1' }]; },
        enter: () => { const w = pickLayer('Window'); if (w) { w.play = 'loop'; w.fps = 2; SB.commit(); } S.pxMode = 'draw'; S.brush.color = '#FFEC27'; SB.invalidate('ctxbar'); },
        task: { check: () => { const w = named('Window'); return !!w && Object.keys(w.frames[0].px || {}).length >= 4; }, hint: 'Scribble inside the small square on the house.', doIt: T => { const [x0, y0, x1, y1] = win(T), w = named('Window'); if (w) paint(w, (x, y) => x > x0 && x < x1 && y > y0 && y < y1, '#FFEC27', 0); } } },
      { say: 'Click + to add frame 2. The Window layer plays its frames on a loop, 2 a second.', show: '#framesBar .th.add', mouse: 'left', enter: () => pickLayer('Window'),
        task: { check: () => { const w = named('Window'); return !!w && w.frames.length >= 2; }, doIt: () => { pickLayer('Window'); SB.frames.act('add'); } } },
      { say: 'Frame 2: the light is off. Paint the same square dark.', allow: ['stage', '#ctxbar'], mouse: 'drag', draw: true, at: T => { const r = win(T); return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; }, ghost: T => { const [x0, y0, x1, y1] = win(T); return [{ poly: [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0], label: 'Frame 2' }]; },
        enter: () => { pickLayer('Window'); S.brush.color = '#1D2B53'; S.pxMode = 'draw'; if (S.tool !== 'pixel') SB.tool.set('pixel'); SB.invalidate('ctxbar'); },
        task: { check: () => { const w = named('Window'); return !!w && w.frames[1] && Object.keys(w.frames[1].px || {}).length >= 4; }, hint: 'Scribble inside the small square again.', doIt: T => { const [x0, y0, x1, y1] = win(T), w = named('Window'); if (w && w.frames[1]) paint(w, (x, y) => x > x0 && x < x1 && y > y0 && y < y1, '#1D2B53', 1); } } },
      { say: 'Play it! The window blinks on and off.', key: 'play', show: '#btnPlay', task: { check: () => S.playing, doIt: () => SB.time.play() } },
      { say: 'Press Space (or the same button) to stop.', key: 'play', show: '#btnPlay', task: { check: () => !S.playing, doIt: () => SB.time.pause() } },
      { tip: true, free: true, say: 'A walk is the same: a few frames of a little hero, 8 to 12 a second. Hold in the frames bar sets how frames play (Loop, Play once, Ping-pong).' },
      { tip: true, free: true, say: 'Want smooth shapes after all? Right-click a pixel layer › Convert to vector drawing. A gradient can turn into vector art too: To vector in its bar.' },
      { tip: true, free: true, say: 'For Unity or Godot, the export keeps the pixels sharp: each frame of a pixel art screen goes as one crisp picture.' },
    ],
    outro: 'Your pixel scene is ready, and it moves. Add a hero with the Pixel brush, give it two frames, and make it walk.',
  });
})(window.SB);
