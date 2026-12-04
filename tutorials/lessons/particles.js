/* Tutorial: particles. A campfire at night: fire on the logs (aimed with its arrow), sparks, a firefly that leaves a
   trail as it flies (Layer moves), snow from a line at the top, and leaves made from your own drawing (format: js/tours/tours.js). */
'use strict';
(function (SB) {
  const S = SB.state, tree = SB.tree, at = SB.tours.at, TR = SB.tracks;
  const ptc = look => () => tree.all().find(o => o.type === 'particles' && o.ptLook === look);
  const fire = ptc('fire'), snow = ptc('snow'), sparks = ptc('sparkles'), fly = ptc('magic');
  const spot = T => [T.W * 0.5, T.H * 0.74];
  const popItem = label => () => [...document.querySelectorAll('.pop-list button')].find(b => b.textContent.trim() === label && b.offsetParent);
  const add = (look, x, y) => { SB.popover.close(); const o = SB.add.particles(look); if (x != null) { o.x = Math.round(x); o.y = Math.round(y); SB.commit(); } return o; };
  /** The tip of a particle layer's orange arrow, on the stage (where to drag it). */
  const tip = o => { if (!o) return [0, 0]; const lt = tree.localTime(o), sp = TR.value(o, 'ptSpeed', lt), d = TR.value(o, 'ptDir', lt) * Math.PI / 180, L = Math.max(20, sp * SB.particles.ARROW), q = SB.xf.world(o).transformPoint(SB.util.pt(Math.cos(d) * L, Math.sin(d) * L)); return [q.x, q.y]; };
  /** A row of the side panel (its label starts with text), with its section open. */
  const field = (sec, text) => () => { const was = SB.fields.open[sec]; SB.fields.open[sec] = true; if (!was) SB.invalidate('inspector'); return [...document.querySelectorAll('#inspector .f')].find(f => f.textContent.trim().startsWith(text) && f.offsetParent) || null; };
  const pick = o => { if (o) { tree.select([o.id]); SB.invalidate('inspector', 'ctxbar'); } };
  SB.tours.add({
    id: 'particles', group: '2 Effects and video', title: 'Particles: a campfire', minutes: 7, level: 'Easy', duration: 6,
    blurb: 'Fire, sparks, a firefly trail, snow and falling leaves: lots of little moving bits, without drawing each one.',
    desc: 'Particles send out many small dots, sparks, stars or your own drawings that fly, fall, fade and glow. You light a campfire and aim it with its arrow, give a flying firefly a trail, let snow fall from a line across the sky, and turn a leaf you drew into falling leaves.',
    learn: ['Adding particles from a ready look', 'Aiming them: the arrow (direction and speed)', 'Where they are born: a point, a line, a circle, a box', 'Layer moves: carry them, or leave a trail', 'Your own drawings as particles', 'The bar above the stage, the panel and its ? help'],
    preview(c, t, w, h) {
      c.fillStyle = '#1B1838'; c.fillRect(0, 0, w, h); c.fillStyle = '#6B3F2A'; c.fillRect(w * 0.4, h * 0.78, w * 0.2, h * 0.05);
      c.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) { const u = ((t * 0.9 + i * 0.137) % 1), x = w * 0.5 + Math.sin(i * 7.1) * w * 0.06 * (1 - u) + u * w * 0.05, y = h * 0.78 - u * h * 0.4, r = 14 * (1 - u) + 2; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, u < 0.4 ? '#FFD23F' : '#FF5A2A'); g.addColorStop(1, 'rgba(255,60,30,0)'); c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }
      const fx = (t * 0.3 % 1) * w, fy = h * 0.3 + Math.sin(t * 3) * h * 0.06; for (let k = 0; k < 14; k++) { c.fillStyle = `rgba(183,148,255,${0.8 - k * 0.05})`; c.beginPath(); c.arc(fx - k * 7, fy - Math.sin((t - k * 0.03) * 3) * 4, 3 - k * 0.15, 0, 7); c.fill(); }
      c.globalCompositeOperation = 'source-over'; c.fillStyle = '#fff';
      for (let i = 0; i < 30; i++) { const u = ((t * 0.15 + i * 0.173) % 1), x = (i * 0.311 % 1) * w + Math.sin(t + i) * 6, y = u * h; c.beginPath(); c.arc(x, y, 2 + (i % 3), 0, 7); c.fill(); }
    },
    setup(T) {
      const D = S.project.duration, [x, y] = spot(T); S.project.bg = '#1B1838';
      const l = tree.make('shape', { name: 'Logs', shape: 'round', w: 300, h: 56, radius: 26, fill: '#6B3F2A', stroke: '#3A2216', strokeW: 6, x, y: y + 34, start: 0, dur: D });
      const g = tree.make('shape', { name: 'Ground', shape: 'rect', w: T.W, h: T.H * 0.2, fill: '#2A2550', strokeW: 0, x: T.W / 2, y: T.H * 0.92, start: 0, dur: D });
      const leaf = tree.make('draw', { name: 'My leaf', x: T.W * 0.88, y: T.H * 0.16, start: 0, dur: D }); // a leaf drawn as a filled path: it becomes the particles' picture
      leaf.frames = [{ strokes: [{ b: 1, subs: [{ p: [0, -40, 28, -28, 30, 18, 0, 40, -30, 18, -28, -28, 0, -40], cl: 1 }], c: '#7A3B12', s: 3, fc: '#F28C28' }, { c: '#7A3B12', s: 3, pts: [0, -36, 0, 46] }] }];
      S.objects.push(l, g, leaf); tree.reindex(); tree.select([]); SB.tool.set('select');
    },
    steps: [
      { say: 'Particles are lots of little bits that fly, fall and fade: fire, smoke, snow, confetti. Let’s light a campfire.' },
      { say: 'Click Particles in the tool bar.', show: at.tool('Particles'), mouse: 'left', task: { check: () => !!popItem('Fire')(), doIt: () => { const b = at.tool('Particles')(); if (b) SB.add.particlesMenu(b); } } },
      { say: 'Choose Fire. Each look has its own icon.', show: popItem('Fire'), mouse: 'left', task: { check: () => !!fire(), doIt: T => { const [x, y] = spot(T); add('fire', x, y); } } },
      { practice: true, free: true, say: 'Drag the fire onto the logs (drag its middle, not the orange arrow).', at: spot, mouse: 'left', task: { check: T => { const f = fire(); return !!f && Math.hypot(f.x - spot(T)[0], f.y - spot(T)[1]) < 90; }, hint: 'Drag the fire’s middle to the logs.', doIt: T => { const f = fire(); [f.x, f.y] = spot(T); SB.commit(); pick(f); } } },
      { say: 'The dashed line is where the flames are born: a line. In the bar above the stage, make Length about as wide as the logs (around 200).', show: at.title('How big the area'), enter: () => pick(fire()), task: { check: () => { const f = fire(); return !!f && f.area >= 150; }, hint: 'Drag the Length slider in the bar above the stage.', doIt: () => { const f = fire(); f.area = 200; SB.commit(); } } },
      { say: 'The orange arrow aims them. Its direction is where they fly. A wind blows from the left: drag the arrow’s round tip up and to the right, so the flames lean.', at: T => tip(fire()), mouse: 'drag', allow: ['stage'], draw: false, minTime: 1200, enter: () => pick(fire()), task: { check: () => { const f = fire(); const d = f && TR.now(f, 'ptDir'); return !!f && d > -80 && d < -15; }, hint: 'Grab the round end of the orange arrow (not the fire) and drag it up and to the right. Shift keeps 15° steps.', doIt: () => { const f = fire(); SB.tracks.set(f, 'ptDir', -60); SB.commit(); } } },
      { practice: true, free: true, say: 'The arrow’s length is their speed. Drag the tip further out so the fire burns higher (Speed in the bar works too).', at: T => tip(fire()), mouse: 'left', task: { check: () => { const f = fire(); return !!f && TR.now(f, 'ptSpeed') >= 320; }, hint: 'A longer arrow is faster. Or raise Speed in the bar above the stage.', doIt: () => { const f = fire(); SB.tracks.set(f, 'ptSpeed', 380); SB.commit(); } } },
      { say: 'Two dashed lines around the arrow show the Spread: how far apart their directions are. In the bar, lower Spread to about 10° for a tight flame.', show: at.title('How far apart'), task: { check: () => { const f = fire(); return !!f && TR.now(f, 'ptSpread') <= 14; }, hint: 'Spread is in the bar above the stage.', doIt: () => { const f = fire(); SB.tracks.set(f, 'ptSpread', 10); SB.commit(); } } },
      { say: 'Now a firefly: click Particles again and choose Magic trail.', show: () => popItem('Magic trail')() || at.tool('Particles')(), mouse: 'left', task: { check: () => !!fly(), doIt: T => add('magic', T.W * 0.15, T.H * 0.3) } },
      { say: 'Let’s make it fly across the sky. We keyed it moving from left to right for you. Press play and watch: the sparks move with it, like a ball of light.', key: 'play', show: '#btnPlay',
        enter: T => { const m = fly(); if (!m) return; m.tracks.x = [{ t: 0, v: Math.round(T.W * 0.12), e: 'smooth' }, { t: S.project.duration, v: Math.round(T.W * 0.88) }]; m.tracks.y = [{ t: 0, v: Math.round(T.H * 0.32), e: 'smooth' }, { t: S.project.duration / 2, v: Math.round(T.H * 0.18), e: 'smooth' }, { t: S.project.duration, v: Math.round(T.H * 0.3) }]; SB.commit(); SB.time.pause(); SB.time.set(0); },
        task: { check: () => S.playing, doIt: () => SB.time.play() } },
      { say: 'Stop it.', key: 'play', show: '#btnPlay', task: { check: () => !S.playing, doIt: () => SB.time.pause() } },
      { say: 'In the panel, Motion › Layer moves says what happens when the layer moves. Choose Leave a trail: each spark stays where it was born and the firefly draws a trail.', show: field('Motion', 'Layer moves'), enter: () => pick(fly()), task: { check: () => { const m = fly(); return !!m && m.ptSpace === 'world'; }, hint: 'Select the Magic trail layer, open Motion in the panel, then Layer moves › Leave a trail.', doIt: () => { const m = fly(); m.ptSpace = 'world'; SB.commit(); SB.invalidate('inspector'); } } },
      { say: 'Play again and compare: now it leaves a trail behind it.', key: 'play', show: '#btnPlay', enter: () => { SB.time.pause(); SB.time.set(0); }, task: { check: () => S.playing, doIt: () => SB.time.play() } },
      { say: 'Stop it.', key: 'play', show: '#btnPlay', task: { check: () => !S.playing, doIt: () => SB.time.pause() } },
      { practice: true, free: true, say: 'Snow: Particles, then Snow. It is born on a long line, so drag it to the top of the screen.', show: () => popItem('Snow')() || at.tool('Particles')(), task: { check: T => { const s = snow(); return !!s && s.y < T.H * 0.2; }, hint: 'After adding Snow, drag it up to the top edge.', doIt: T => { const s = snow() || add('snow'); s.x = Math.round(T.W / 2); s.y = -10; SB.commit(); } } },
      { say: 'Particles can be your own drawing. With the Snow selected, open Look in the panel and set Shape to Your pictures…', show: field('Look', 'Shape'), enter: () => pick(snow()), task: { check: () => { const s = snow(); return !!s && s.ptShape === 'pictures'; }, hint: 'Select the snow, open Look in the panel, Shape › Your pictures…', doIt: () => { const s = snow(); s.ptShape = 'pictures'; SB.commit(); SB.invalidate('inspector'); } } },
      { say: 'Then From layer › My leaf (the orange leaf at the top right). Every frame of that layer is one picture: snow becomes falling leaves.', show: field('Look', 'From layer'), task: { check: () => { const s = snow(), l = tree.all().find(o => o.name === 'My leaf'); return !!s && !!l && s.ptSrc === l.id; }, hint: 'In Look, From layer › My leaf.', doIt: () => { const s = snow(), l = tree.all().find(o => o.name === 'My leaf'); s.ptSrc = l.id; s.sizeMin = 26; s.sizeMax = 44; s.spin = 120; SB.commit(); SB.invalidate('inspector'); } } },
      { say: 'Your drawing is the picture, so hide the original leaf: click the eye on the My leaf row in the timeline (or right-click it › Hide).', show: T => { const l = tree.all().find(o => o.name === 'My leaf'); return l && document.querySelector(`#tl .tl-row[data-id="${l.id}"] [data-act="vis"]`); }, mouse: 'left', task: { check: () => { const l = tree.all().find(o => o.name === 'My leaf'); return !l || !!l.hidden || !SB.tracks.shown(l, tree.localTime(l)); }, hint: 'The eye at the left of its row in the timeline hides it.', doIt: () => { const l = tree.all().find(o => o.name === 'My leaf'); l.hidden = true; SB.commit(); } } },
      { say: 'One last pop of sparks: Particles › Sparkles, and drag it just above the fire.', show: () => popItem('Sparkles')() || at.tool('Particles')(), task: { check: () => !!sparks(), doIt: T => { const [x, y] = spot(T); add('sparkles', x, y - 140); } } },
      { say: 'Press play.', key: 'play', show: '#btnPlay', enter: () => { SB.time.pause(); SB.time.set(0); }, task: { check: () => S.playing, doIt: () => SB.time.play() } },
      { say: 'Stop it.', key: 'play', show: '#btnPlay', task: { check: () => !S.playing, doIt: () => SB.time.pause() } },
      { tip: true, free: true, say: 'More in the panel: Emitting (On) starts and stops them, and you can key it; bursts instead of a stream; colors that fade from one to another; Glow. The small ? next to a setting says what it does.' },
    ],
    outro: 'A campfire, a firefly with a trail and falling leaves! Particles also go to Unity and Godot with the same settings.',
  });
})(window.SB);
