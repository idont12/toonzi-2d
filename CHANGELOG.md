# Toonzi 2D changelog

Toonzi 2D was called "Storyboard Studio" until this release. The notes below are the original developer notes, kept as they were written.

## Storyboard Studio (original README)

A 2D animation tool that runs in the browser. Open `index.html` by double-clicking it.
There is no build step and no server. Everything you make stays on your device.

## Layout

The layout adapts to the screen. You can also choose one in Settings › Appearance.

| Layout | When it's used | What changes |
|---|---|---|
| Desktop | Wide windows | Tools on the left, properties on the right, timeline below |
| Tablet | Medium windows | The properties panel slides over the stage (panel button, or `I`) |
| Phone | Narrow or vertical | Stage on top, tools in a strip, and a dock with Timeline / Layer tabs |

**Big stage** (`F`) hides the top bar and the properties panel. One menu button on the stage opens Settings, Export, the side panel and New project. The timeline below shows only the selected layers, with play, frame steps, the time and a "+ Frame" button.

**Tool bar:** the "…" button at the bottom of the tool bar lets you hide tools and change their order (drag or arrows). It is saved on this device.

**Snapping and guides:** the magnet in the zoom box (or `;`) switches snapping for layers and screens. Hold Alt to switch it for one drag.

Touch gestures:
- Two fingers pan and pinch-zoom the stage.
- A long press does what right-click does.
- Handles and rows get bigger on touch screens.

## Project structure

```
index.html            loads everything in order (read it top to bottom)
css/app.css           all styles; colors and sizes are tokens at the top
vendor/mediabunny.js  video file writer (MPL-2.0)
js/core/              helpers, state + undo, layer tree, keyframes, matrices, icons
js/render/            bezier paths, stroke drawing + brushes, fill bucket, scene renderer
js/model/             frames, object types (types/), editing commands (ops.js), screens, targets, screen templates (templates.js)
js/effects/           effect engine + the effect library
js/rig/               bones (rig.js), physics, controllers + constraints (controls.js), their interface (ui.js), the controller designer (designer.js) and saved rigs (library.js)
js/tools/             select, brush/eraser/fill/smooth, pen/points, cut, motion path
js/ui/                stage, board (screens), panels, timeline, inspector, menus, shortcuts, settings
js/io/                media, SVG/PSD/PDF import, export (video, images, Lottie, Unity, Godot, Blender FBX), project files + autosave
js/example.js         the example project
js/app.js             start-up
```

Everything hangs off one global, `SB`. Every file starts with a comment that says what it does.

## How to extend it

**Add an effect.** Add one call to `js/effects/library.js`:

```js
fx({ id: 'squash', label: 'Squash', cat: 'loop', params: ['amt', 'speed'],
     apply(r, x) { const k = Math.sin(x.T * 6) * 0.1 * x.amt; r.sx *= 1 + k; r.sy *= 1 - k; } });
```

It appears automatically in the inspector, the layer menu and the timeline. `cat` is one of:
- `loop` (repeats)
- `static` (a look)
- `in` (start of the clip)
- `out` (end of the clip)

See `js/effects/engine.js` for everything `r` and `x` contain.

**Add a tool.** Call `SB.tools.add({...})` with `down`, `move`, `up`, `overlay` and `bar`, as in `js/tools/draw.js`. It appears in the tool rail.

**Add an object type.** Call `SB.types.add({...})` with `defaults`, `bounds`, `draw`, `sections` (inspector fields) and `props` (animatable values). See `js/model/types/`.

**Add an import format.** Call `SB.importers.add({ id, test(file), run(file) })` in `js/io/import.js`.

**Add an export format.** Add an entry to `FORMATS` in `js/io/export.js`.

**Add a shortcut.** Add a line to `ACTIONS` in `js/ui/keys.js`. Users can rebind it in Settings.

**Add an inspector field.** Add `{ k, label, type, anim }` to a type's `sections`. The field format is documented at the top of `js/ui/fields.js`.

**Change the look.** Edit the tokens at the top of `css/app.css`.

## Data

A project is `{ project, objects }`:
- `objects` is the layer list. The front layer is first, and groups hold `children`.
- Keyframes live in `o.tracks[propertyId] = [{ t, v, e }]`.
- Drawing frames hold strokes of four kinds, described at the top of `js/render/paths.js`.

Project files from the previous single-file version open and are upgraded automatically.

## Rigs, physics, controllers, shots and screens

How they fit together: every layer's position comes from its keyframes, then
**controllers** (order 10/30), **constraints** (20) and **physics** (40) adjust it
(`SB.tracks.hook(order, fn)`). A layer attached to a **bone** is carried by it
(`SB.xf.follow`), or bent by all bones (`SB.scene.deformer`). So a controller can
drive a rig's root, a bone can carry a layer that has physics, a balloon can hang
from a bone, and a pupil can follow a controller, all at once.

- **Bones** (`J`): click to place joints, Enter to finish. Drag a tip to pose with IK, drag a bone to turn it. Bones can be pinned or dynamic (follow-through). Layers attach to a bone or bend with the rig; paint weights to fine-tune bending.
- **Physics**: moving bodies, surfaces, and things hanging from a bone. Key "Simulate" to start it at a moment; drag the orange handle to aim the throw.
- **Controllers**: record how layers look with the knob at a few spots; moving the knob blends between them. A state holds any value you can key: position and look, colors, the shown drawing frame, effect settings and switches, bone angles of a rig, constraint influence (`SB.controls.stateProps`). Frames and on/off values switch to the nearest spot; numbers blend smoothly.
- **Controller designer** ("Design a controller…" in the Controllers menu, the controller panel or the bar above the stage): pick a box or a circle, set its width and height, choose whether the knob moves both ways, only left–right or only up–down, click to place key points, name them, save. Then record a state at each point as usual. Saved as `ctype:'custom'`, `cshape`, `rw`/`rh`, `lock`, `points:[{k,name,u,v}]`.
- **Recording a point** lists every value that differs from the rest point; edit them there or remove one (it keeps the rest value). Outside recording, the "Drives" chips show what a controller changes; × stops driving that value (`L.ignore`).
- **Pick mode** (js/ui/picker.js): connecting a layer to a bone, a rig, a controller, a constraint target or a group never shows a long list. The bar above the stage says what to pick ("Pick a bone for Head"), the pointer becomes a target, and things you can pick are outlined and tinted on hover. Click one on the stage or its row in the timeline; Esc cancels.
- **Constraints**: move toward, look at, copy position/rotation/scale of a layer or controller.
- **Shots** (`Ctrl+Shift+S`): a group with its own time. Move and trim it like a clip, double-click to edit inside, Esc to go back.
- **Screens** (`M`): several canvases on one board, each with its own size, length, background and timeline. Drag a layer onto another screen to move it there.

**Panel layout:** each layer has Effects and Transitions as two sections, and three sections to connect it: **Rig**, **Physics** and **Controls** (controllers and constraints). Aligning and ordering several layers is in the right-click menu (Arrange); the panel keeps a small Mask section.

**Screens:** the pencil next to a screen opens its own Screen settings (size, frame rate, length, background). The gear in the top bar opens the tool's Settings (appearance, shortcuts). Snap and guides is the Snap switch in the top bar (`;`).

**Tool bar groups** (like Illustrator): in the tool bar editor, the link button puts a tool in the group of the tool above it. A group shows one tool with a small corner mark; right-click or hold it to choose another, which then shows in the bar.

**Big stage** (`F`): the dock switches between the Timeline of the selected layers and the drawing Frames; the menu button has Exit big stage.

**Masks** have two settings: show what is **inside** or **outside** the shape, and
whether the **shape is visible**. A visible mask shape is always drawn behind the
layers it masks. The eye on a mask's timeline row switches the shape. (js/ui/masks.js)

**Cutting clips** works like Premiere: `S` or the scissors in the timeline bar cut the selected clips at the playhead (or every clip under it when nothing is selected). The Cut tool in the side tool bar (`C`, js/tools/cut.js) turns the pointer into scissors: a line on the clip shows where a click will cut (it snaps to frames and the playhead), and clicking a layer on the stage cuts it at the playhead. A cut clip stays one layer on one row, with parts you move, trim or delete on their own (`o.parts` in js/core/tree.js). Works on every kind of layer, including groups, shots, video and audio.

**Imported masks:** SVG clip paths and masks, Photoshop clipping masks and layer masks, and Illustrator/PDF clipping (when imported as vector layers) all come in as working masks.

**Frame library:** with Auto key on, clicking a frame keys it at the playhead. With it off, a key at the playhead is changed in place; otherwise the frame shows as a preview until you press the key button.

**Record motion** (`R`) records layers, bone poses (drag a tip or a bone) and controller knobs.

**Constraints:** dragging, turning or scaling a constrained layer changes where it
sits relative to what it follows. When an exact constraint sets a value, the
drag edits the constraint's offset instead, and the panel locks that field.

Still to come: boolean shape operations (combining shapes).

## Round 7 additions

**Tool bar editor:** drag a tool by its grip onto another tool to put it in that tool's group; drag it between tools to move it (a member dropped inside a group joins it, dropped elsewhere it becomes a tool of its own). The ⋯ at the top chooses which buttons each row shows (group, move up/down, show/hide).

**Timeline bar:** the ⋯ at its end opens the same kind of editor: drag to reorder, hide buttons, add dividers (`S.tbar`). Big stage has the keyframe and Auto key buttons too.

**Button names** (Settings › Appearance): show names next to buttons like Snap.

**Layer colors** (Project / Screen settings): one color per kind of layer for light mode and one for dark mode, saved in the project (`S.doc.layerColors`, js/ui/colors.js).

**Position and look** is laid out like Figma: Alignment (to the screen for one layer, to each other for several), Position, Size, Rotation with flip buttons, Appearance and Pivot. Drag a field's letter left or right to scrub its value.

**Layer styles:** Drop shadow, Outline and Inner shadow, each with color, opacity, size or distance, and a blend mode (normal, multiply, screen, overlay, add…). They live in `r.styles` and are drawn in `js/render/scene.js` (`styled`).

**Your own effects** (Settings › Effects): paste one effect as code and press Add effect. It is kept on this device and shows up with the built-in effects. The format:

```js
{
  id: 'myEffect',        // unique id
  label: 'My effect',    // its name in menus
  animated: false,       // false = a look that stays on, true = it moves over time
                         // (or cat: 'in' / 'out' for a transition)
  params: { amt: { label: 'Amount', min: 0, max: 2, step: 0.05, def: 1 } },
                         // or ['amt', 'speed', 'dur', 'dir'] for the ready-made ones,
                         // a color: { label: 'Color', type: 'color', def: '#ff0000' },
                         // a choice: { label: 'Mode', options: { a: 'A', b: 'B' }, def: 'a' }
  apply(r, x) {
    // r: x, y, sx, sy, rot, opacity, filters[] (CSS filters), glow, styles[] (see js/effects/engine.js)
    // x.e: this effect's settings, x.T: seconds since it started × speed,
    // x.u: 0 → 1 progress of a transition, x.o: the layer, x.sc: stage scale
    r.rot += Math.sin(x.T * 4) * 10 * x.e.amt;
  }
}
```
A broken effect shows a message once and never stops the stage (js/effects/custom.js).

**Designed transitions** (Settings › Transitions, or Design a transition… in a layer's Transitions): animate circles, boxes and triangles on a small timeline; only what is inside the shapes shows. Start from a preset (iris, wipe, doors, blinds, diamond, triangle, bubbles), drag shapes to move them, corners to size them, the dot above to turn them; every change makes a key at the playhead. Saved in the project (`S.doc.transitions`, js/ui/transitions.js) and listed with the other transitions with a ★.

## Round 8 additions

**Keyframe menus:** right-clicking a diamond on a layer's own row works on every keyframe at that time (ease, copy, delete…), even at the very start of a clip. **Custom curve…** opens a speed graph: drag its two handles (it can overshoot), pick a preset, and watch the layer play alone next to it; the stage and timeline follow live. Saved on keys as `e: 'bez', bz: [x1, y1, x2, y2]` (js/ui/curves.js, `SB.tracks.bezier`).

**Designed transitions** now animate the layer itself (move, scale X/Y, turn, fade, blur) and add shapes in three modes: **Mask** (only what is inside shows), **Cut** (what is inside is removed) and **Piece** (that part of the layer flies on its own: move, turn, scale, fade). 0% is the layer gone, 100% the layer as normal; as an Out transition it plays backwards. Presets: Pop and spin, Rise and unblur, Slide and stretch, Iris, Wipe, Blinds, Split in two, Four pieces, Hole closes. The renderer calls `SB.transitions.composite()` on the layer's own canvas.

**More:** several effects of the same kind on one layer (Drop shadow 1, Drop shadow 2…); controllers can show a name on the stage and have their own color; alignment has a "To each other / To the screen" choice; the Shape section is laid out like Figma (kinds as icons, W/H, Fill and Stroke rows with hex codes); Button names (Settings › Appearance) shows names on the top bar and timeline buttons; a controller that moves one way is drawn as a line in the designer.

## Round 9 changes

**Keyframes behave like After Effects' stopwatch:** a value that has keyframes gets a new (or updated) keyframe whenever you change it, so "keyframe, move the playhead, move the layer" makes a tween. Auto key now means: also start animating values that have no keyframes yet. `SB.tracks.offset()` still moves a whole animation.

**Custom curve** is a small pop-up next to the menu: drag the two handles or pick a preset, and the stage plays that stretch of the animation over and over while it is open.

**Transition designer:** drag keys along their row to retime them; right-click a key for its easing (Smooth, Linear, Speed up, Slow down, Overshoot, Bounce, Elastic, Hold, Custom curve…).

**Outline** grows in doubling steps around a 24-point circle, so big outlines stay smooth. Controller names sit at the top left of the controller.

## Round 10 changes

**Keyframes without Auto key:** changing a value that has keyframes, at a time with no keyframe, is only a preview. Press the keyframe button (K) to keep it; moving the playhead drops it (like Blender). A keyframe already at the playhead is simply updated. With Auto key on, every change is keyed (`SB.tracks.set`, `pending`).

**Timeline keyframes:** Shift-click (or Ctrl-click) adds a keyframe to the selection or takes it out; Shift+Alt-click selects every keyframe between the last one clicked and this one (on one row, one layer, or the layers in between). With keyframes at two or more times selected, a box appears over them: drag its ends to stretch or squeeze them, keeping their spacing in proportion. A keyframe at the very edge of a clip no longer blocks trimming, and trimming from the left hides the start of the animation.

**Video and audio:** Speed % and Paused (both keyframable), Hold this frame / Play again here, and Split sound into its own layer (`SB.media.timeAt`, `SB.ops.splitSound`). Changing the speed without keyframes stretches the clip to keep the same part of the file; exported sound follows speed and pauses.

**Transition designer:** Ctrl+Z / Ctrl+Shift+Z undo and redo, draw your own shape (click corners or drag; Enter or double-click closes it) for masks, cuts and pieces, and a new piece starts on "Its shape". The custom curve pop-up can be dragged by its title.

## Round 11 changes

**Transition designer drawing:** two tools for your own shapes. *Draw* is one freehand stroke (letting go closes it) with a Smoothing slider; *Pen* places sharp corners with a click and curved points with click-and-drag. "Edit points" on a drawn shape shows its points: drag a point or its round handles, click the outline to add a point, double-click a point to make it sharp or round, Delete removes it; Round all / Sharp all. Points are `[u, q, hu?, hq?]` (a handle makes the point round). The designer keeps one size, so the preview never moves while you draw.

**Key spacing handles** sit in the timeline ruler, which stays at the top while you scroll the rows.

**Video playback:** the Trim start field and the Paused checkbox are gone (drag the clip's left end to trim). "Hold this frame" toggles to "Play on from here"; "Pick a frame…" opens a small picker (slider, frame steps, preview) to choose which frame of the file shows from the playhead. Both are keys on `showAt` (seconds into the file, -1 = plays on); while a frame shows, the clip's own time stands still, so it plays on from where it stopped (`SB.mediaOps`). Older projects with Paused keys still work. The right-click menu of a video has Split sound and Hold / Play on.

**Trimming from the left** redraws the row while you drag, so keyframes stay where they are in time and the start disappears (it no longer looks like it cuts from the right until you let go).

**Bones move and scale:** besides turning, every bone can move (`bonex:` / `boney:`, in its parent's space) and scale (`bonesx:` length, `bonesy:` width), all keyframable and usable by controllers. Children follow. On the stage, the rig bar has Turn / Move / Scale: in Move, drag a bone to move it (Shift: straight); in Scale, drag a bone or its tip (Shift: evenly, Alt: only wider). The bone panel has Turn, Move X/Y, Length %, Width % and Reset pose. Each bone's pose is now a matrix (`SB.rig.placeBone`).

**B-bones:** give a bone 2–16 segments and it bends as a smooth curve, like Blender's B-bones. Its ends follow the bones before and after it (can be turned off), Ease in / Ease out set how far, and Curve in / Curve out (keyframable) push its start and end sideways. Layers that bend with the rig follow the curve segment by segment (each point blends the two nearest cuts). Drawings and shapes get extra points along long straight lines so they bend smoothly.

## Round 12 changes

**B-bones, simpler:** a bone with Segments above 1 is a chain of equal segments (it replaces round 11's curve with ease and curve sliders). On the stage, a selected rig shows a dot at every joint inside a segmented bone: drag a dot (Turn mode) to turn the segment before it, and the rest of the bone follows. Alt-drag the tip turns the last segment. The panel has only Segments, Bend (curls the whole bone evenly), the angle of the segment you last touched, and Straighten. Values: `bonebend:<id>` and `bseg:<id>:<k>`, all keyframable and usable by controllers. Child bones start at the end of the chain, in the direction of its last segment (`mEnd`), so B-bones work with IK, Move, Scale and dynamics. Layers that bend with the rig follow the joints; binding stores the joints' frames (`bind.bbf`), so binding while curled works too.

**Rig bar:** icons only (Turn, Move, Scale, Add bones, Keyframe, Always show); what each does is in its tooltip, and names show with Settings › Button names. The help text is gone from the bar.

**Frame library + Auto key:** in a "Pick with keyframes" layer, adding a blank frame (or duplicating one) with Auto key on keys the new frame at the playhead, so you keep drawing on it. Adding or deleting frames renumbers the frame keyframes so each one keeps showing the same drawing.

**Selection box in the timeline:** drag in empty timeline space (between clips, in the animation rows, or below the layers) to draw a box; every keyframe inside is selected (Shift or Ctrl adds). The timeline scrolls when you drag near its edge. A click without dragging moves the playhead there.

**Hand tool (H):** drag to move around the stage, like the middle mouse button or holding Space.

## Round 13 changes

**Export, rebuilt** (`js/io/export.js`): at the top, a drop-down with a check box per screen (it starts on the screen you worked on last). With two or more screens chosen, "Combine them into one" renders them side by side as on the board (each plays its own timeline); otherwise each screen is its own file and they come together in one ZIP. Export as **Video** (MP4, WebM, MOV, MKV, with sound), **Sprite sheet** (+ JSON) or **Images (ZIP)** in PNG, JPG, WebP or AVIF. Formats that can keep transparency show "Transparent background" (PNG, WebP, AVIF, and WebM / MKV video with VP9 alpha). Frame rate, size, quality, columns and JSON are kept. Videos are encoded with WebCodecs and written by Mediabunny (`vendor/mediabunny.js`, MPL-2.0, https://github.com/Vanilagy/mediabunny), which replaces mp4-muxer. Browsers can't save AVIF from a canvas, so `js/io/avif.js` encodes an AV1 key frame with WebCodecs and writes the AVIF container itself (alpha as an auxiliary image). Without an H.264 encoder, MP4/MOV use VP9 and say so.

**Delete a screen with the Delete key:** click a screen's name (it gets an outline), then Delete asks before deleting it.

**Effect designer** (`js/ui/fxdesigner.js`, Effects › "Design an effect…", or Settings › Effects): pick a kind (Look, Animated, In, Out), then add changes: move, size, width, height, turn, opacity, blur, brightness, contrast, color strength, hue, black & white, sepia, invert, glow, shadow. Animated changes move with a pattern (wave, bounce, beat, shake, blink, keep going) at a speed; In/Out changes ease back to normal with an ease and a length. A live preview plays while you edit, and presets give a start. Saved in the project (`S.doc.fxDesigns`), each design is the effect `fd:<id>` (marked ✦) with Amount (and Speed or Length) per layer.

**Locking a rig:** a locked rig (lock button in the rig bar, the Rig panel or the timeline) can still be posed and keyframed, but its bones can't be added, moved, deleted or changed, and the rig itself can't be moved. A locked layer that bends with a rig still bends, and clicks on it go to the bones.

**Constraints to a bone:** a constraint's target can be one bone of a rig (Follow… › Pick a bone of a rig…, or the target button, which now accepts bones). Choose the bone and where on it (head, middle, tip; segmented bones follow their curve). New constraint **Follow (move and turn with it)**: the layer is carried by its target as if it were inside it; keyframe its influence to hand a layer from one bone to another.

## Round 14 changes

**What a project is made for** (`js/model/targets.js`): a new project asks "What is this animation for?": Video and images, Web animation (Lottie), or Unity and Blender (FBX). The choice decides what menus offer, so everything you make can be exported: effects are filtered (`SB.fx.available`), blend modes and masks are hidden for FBX, erasers for Lottie, video and sound for both. Switch any time in Project settings › Made for. Exporters still list anything left over.

**Lottie export** (`js/io/lottie.js`, uses `js/io/bake.js`): Export as › Lottie writes bodymovin JSON (v5.12) and, optionally, a web page that plays it with lottie-web. Shapes and drawings stay vectors (pen paths, brush strokes and fills), pictures and text become images, groups become parents, masks become track mattes, blend modes carry over. Everything that moves a layer (keys, moving effects, controllers, constraints, physics, bones) is baked frame by frame and thinned out; layers bent by bones get animated paths.

**FBX export** (`js/io/fbx.js`, binary FBX 7.4): Export as › FBX, set up for Unity or Blender. Each layer is a textured plane (picture embedded), groups are empty parents, frame-by-frame drawings are one plane per frame switched on and off, and every rig is a real skeleton: bones are joints (segmented bones become a chain), layers that bend with a rig are skinned meshes with weights, layers that follow a bone hang under it. All motion is baked into keys. Checked in Blender 5.2. Not carried: opacity and fading, filters, masks, blend modes.

**Constraint "Active"**: a keyframable check box per constraint. Off, the layer stays where the constraint last put it; on again, it follows. Relative (local) constraints continue from where they stopped, exact ones jump back to the target.

**New layers start on the playhead's frame**, so a layer made in the middle of the timeline is visible right away (`tree.startAt`).

**Alt + side handle** stretches from the middle: both sides move, the center stays.

**Flip:** right-click selected drawing parts (Points tool) › Flip horizontally / vertically, also in the points bar. Layers: right-click › Flip.

**Blend modes** in the inspector (Appearance › Blend): multiply, screen, overlay, add, darken, lighten, soft light, hard light, difference, color dodge/burn, exclusion, hue, saturation, color, luminosity.

**New effects:** Change color (color, intensity, fill / tint / multiply) and Duplicate (grid) (columns, rows, distance between columns and rows).

**Keyframe navigation:** transport buttons and Alt+← / Alt+→ go to the previous / next keyframe; the playhead snaps to keyframes near it while scrubbing (toggle button or Alt+K, hold Alt to move freely).

**Curve editor with more points** (`js/ui/curves.js`): double-click the curve to add a point, double-click a point to make it sharp or round, drag handles (Alt breaks them), Delete removes a point. The graph grows to fit big overshoots. New presets: Big back, Anticipate, Snap, Bounce, Big bounce, Elastic, Wobble. Two-point curves are kept as `k.bz`, more points as `k.bzp`.

## Round 15 changes

**Export dialog:** "Export as" is a drop-down: Video, Sprite sheet, Images (ZIP), Lottie (web), Unity, Godot, Blender (FBX). It starts on the format the project is made for.

**Unity** (`js/io/unity.js`): a `.unitypackage` (double-click it, or Assets › Import Package). Inside `Assets/<project>/`:
- `Sprites/` one PNG per layer frame, imported as sprites (pivot on the layer's origin, 100 px = 1 unit, 2× resolution).
- `<project>.prefab`: GameObjects for groups; SpriteRenderers for layers (Order in Layer follows the layer order; frame-by-frame layers swap sprites); Sprite Masks for masks (the masked layers use Visible Inside Mask, scoped by sorting range; a visible mask also draws its shape); one GameObject per bone under the rig (segmented bones are chains); layers that ride on a bone are children of it; layers that bend with the rig get a Sprite Skin (2D Animation package) driven by the bone GameObjects; controllers are empty GameObjects; an Animator on the root.
- `Animations/`: one AnimationClip per chosen screen, all states of `<project>.controller` (the first is the default).
- `<project>.unity`: a scene with the prefab and an orthographic camera framing the screen.
- `Editor/StoryboardRigSetup.cs` (+ asmdef, only compiled when the 2D Sprite package is there): the bones and weights of bending sprites travel in their import settings, and this applies them once through Unity's sprite data API so they also show in the Skinning Editor (Tools › Storyboard Studio › Set Up Sprite Rigs runs it again).
GUIDs and file ids come from the names, so exporting again updates the same assets.

**Godot** (`js/io/godot.js`): a ZIP with a folder for a Godot 4 project: `<name>.tscn` and `sprites/`. Groups are Node2D, layers Node2D with a Sprite2D per drawing frame, masks a Sprite2D with Clip children holding what they mask, rigs Skeleton2D with Bone2D bones, bending layers Polygon2D skinned to them (same weights), layers that ride on a bone are moved by a RemoteTransform2D on that bone, controllers Node2D. One AnimationPlayer with one animation per screen, plus RESET.

Both use `js/io/engines.js`, which samples the chosen screens frame by frame (like the renderer) and matches layers across screens. Ropes of layers hanging from a bone become stretched sprites. Checked: the Godot scene was rendered by Godot 4.3 and compared with the stage; the Unity prefab, clips and the Sprite Skin bind poses (computed the way 2D Animation does) were evaluated and compared with the stage's deformer (under 0.1 px).

**One character, many animations:** right-click a rig › Saved rigs › Save to Saved rigs (or File › Saved rigs…). It keeps the rig with every layer that bends with it, rides on it or drives it (and their groups) in the project (`S.doc.rigs`). "Place here" puts a copy in the screen you work on. Copies keep a link (`o.link`) to what they came from (duplicating a screen does too), so exporting several screens to Unity or Godot gives one character with one animation per screen.

**Made for:** four choices when a project starts (and in Settings › Made for, or the chip in the top bar): Video and images, Web animation (Lottie), Unity and Godot (one choice: they share the same limits), Blender (FBX). What the format can't carry stays visible but greyed out with the reason as its tooltip: effects (menu and inspector), blend modes, masks (Blender) and outside masks (Unity/Godot), video and audio import, voice recording, the eraser (Lottie). Effects already on a layer that won't export are marked. Projects made for "FBX" before open as Unity and Godot.

## Round 16 changes

**Screen templates** (`js/model/templates.js`): select a screen and "Save as screen template" (screens panel, the board bar, or right-click the stage). Add a screen › From template makes a child screen: its layers are linked copies (`o.tpl`, `o.link`). Every change committed on the template (colors, drawings, positions, bones, binds, effects, new or deleted layers) flows into its children just before the undo step is stored, so undo covers both. A child keeps its own keyframes, timing and visibility, can add its own layers, and can't delete or ungroup the template's (they show a "template" badge). So a rig starts from the same pose in every animation.

**Saved rigs update everywhere:** right-click a rig › Saved rigs › Update the saved rig and all its copies (or Saved rigs › Update … everywhere). The same sync updates every copy in every screen; each keeps its animation.

**Screen length:** a length you set (Settings or the screen panel) stays even when layers are longer (`proj.fixedLen`); their keyframes are kept and the animation ends there.

**Frame view:** the Frames button in the timeline bar counts frames (ruler and the time readout, first frame = 1). "Whole frames" (next to it, only in frame view) keeps the playhead, keyframes and clips on frames: scrubbing, dragging keys or clips, and playback step frame by frame (`SB.time.q`, `qLocal`).

**Motion path as a vector path** (`js/tools/motionpath.js`): its points are the keyframes. Drag a point to move it, drag its handles to bend the path (cubic: `k.ho`, `k.hi` on the X keys), double-click the path to add a point (the curve is split, it keeps its shape), double-click a point for sharp ↔ smooth, Alt-click to remove it. The bar shows Sharp / Smooth / Symmetric / Free for the picked point. Older single bend points still play and become handles when edited.

**Points tool handles:** click an anchor to pick it (pink ring); the bar shows Sharp / Smooth / Symmetric / Free. Smooth keeps the handles in line, Symmetric also keeps them the same length, Free lets each move alone (Alt does the same while dragging). Stored per anchor in `sub.m`.

**What is this animation for?** A grid of the four choices; the note of the one under the pointer shows below. A click picks it; on a touch screen tap one, then Start. The top-bar chip's "What does this change?" opens the same grid with the current choice marked (picking switches). Settings › Made for is a list: name and what it means side by side.

## Round 17 changes

**Sharp when zoomed in** (`js/ui/stage.js`): the screen is a box (`#stageDoc`) that zooms and pans, and the canvas covers just the visible stage area at full resolution; `scene.render(…, { origin })` draws the screen at its place in it. Before, the canvas was the whole zoomed screen, capped at 4096 px, so lines blurred when zoomed in.

**Saved objects** (`js/rig/library.js`, was Saved rigs): right-click any layers › Saved objects › Save as a saved object (a rig brings its layers and controllers). File › Saved objects… lists them: Place here, the pencil to edit, rename, remove. The pencil opens the saved object on its own editing screen (a bar at the bottom: Cancel / Save and update everywhere): change colors, styles, drawings, bones, add or delete layers; saving updates every copy in every screen, and each copy keeps its own keyframes. A copy can also push its changes: Saved objects › Update the saved object from this copy.

**Templates update on request:** the original shows a TEMPLATE tag on the board (TEMPLATE • changed when its copies are behind) and copies show FROM …. When it changed, a pill on the stage, the board bar and the screen section offer "Update N screens" (one undo step); nothing is pushed until then.

**Screen modes:** each screen has its own "made for" (new screens take the current one). Switching to a mode that can't carry some layers asks to remove those things or keep them; kept ones are marked red in the timeline and the inspector says why, with "Remove it" (also right-click › Remove what … can't show). Descriptions in the picker list only the limits, at the same length.

**Export picks fitting screens:** for Lottie, Unity, Godot and Blender the screen list holds only screens made for that format or using nothing it can't show; the others are listed greyed with the reason. Screens being edited are never exported.

**Info buttons:** long hints in the properties panel move into a round "?" in their section's header (`SB.w.info`, `SB.w.tidyHints`); warnings stay visible.

**Paste from other apps** (`js/io/import.js`): Ctrl+V with a picture or SVG on the system clipboard adds it (SVG as editable vector layers); otherwise it pastes layers copied in the app.

## Round 18 changes

- **Templates, more reliable:** a copy now also follows the template's keyframes for every value it hasn't animated itself (so color or position changes made with Auto key on reach the copies too); values a copy animates stay its own (`o.tplT` remembers what the template's keys were at the last update). New layers, also inside groups, arrive in their place; the "changed" state now notices keyframe changes.
- **Copy and paste of layers and groups:** Ctrl+C / Ctrl+X on layers also marks the system clipboard, so Ctrl+V pastes the layers even when an old picture is still on the clipboard; a picture or SVG copied elsewhere afterwards still pastes as a picture.
- **Arrow keys move the selection** (1 px, Ctrl: 10 px), rigs and controllers too; with nothing to move, ← → step through frames. **Shift + ← →** steps one frame, **Shift + ↑ ↓** jumps to the previous / next keyframe (round 40).
- **Export warning** only lists chosen screens that use something the format can't show, by name.

## Round 19 changes

- **Export finished:** the progress bar goes away and a green "Export completed" box shows the file name and size; the button becomes "Export again". A stopped or failed export also hides the bar.
- **Auto key from the start:** with Auto key on, keying a value later in a layer when that value has no keyframe before the playhead also keys it at the layer's start with the value it had there, so the change tweens from the start. Only that value is checked (`SB.tracks.startKey`), not the layer's other keyframes.
- **Keyframes in the ruler:** a strip under the time numbers shows a diamond wherever the selected layers (or, with nothing selected, all layers here) have keyframes, including layers inside groups and every animated value. Drag a diamond to move all the keyframes at that time, click it to jump there, Ctrl-click to add to the key selection; no need to open rows.
- **Shift for straight lines:** Brush and Eraser strokes become a straight level or upright line from where they started (let go of Shift to carry on freehand); the Pen places points level or upright from the last one and keeps handles level or upright; Bones (new joints and dragged tips) do the same. Previews follow Shift while hovering (`SB.tool.straight`).
- **Timeline bar editor is horizontal:** the ⋯ at the end of the timeline bar opens the buttons as a row of tiles in bar order (wrapping onto more lines when narrow); drag a tile left or right to move it, the eye hides or shows it. The tool rail editor stays a vertical list.
- **Phone top bar** fits a 390 px screen again (the Export button no longer pushes the page wider).

## Round 20 changes

- **Keyframes at a clip's edge:** a key right at the start (or end) of a clip is drawn just inside it, whole, and clicking it selects it (trimming works from the edge above it). The ruler's key at 0 is inset the same way.
- **Layer colors** moved to Settings › Project (they belong to the whole project), out of each screen's settings.
- **Timeline bar editor** is a vertical list like the tool bar's (`groupEditor` in shell.js serves both): drag to reorder, drop a button on another (or use the link button) to group them; a grouped button shows one of them, right-click or hold it for the others (`S.tbar.group`, `S.tbar.active`). Time, zoom and the spacer stay alone. Names are three words at most.
- **Line style:** with a drawing selected (Select tool) or parts selected (Points tool), the brush button restyles the lines with any brush; each line keeps its color and width (`SB.brushUI.styleBtn`, `SB.brush.matching`).
- **Several points at once (Points tool):** Ctrl-click adds or removes a point, Shift-click selects every point between the last one and this one, a box around points of the selected paths selects them; drag one to move them all, arrow keys nudge them (Shift: 10 px), Delete removes them, Sharp/Smooth/Symmetric/Free apply to all (`S.selPts`).
- **Simple curve** now fits real curves (Schneider's method, `SB.paths.fitSub`): far fewer points, within about a pixel of what you drew, sharp turns kept as corners; it keeps the brush you draw with (texture, thin ends, wobble, opacity), and paths draw those brush styles too. "Make editable path" and "Fewer points" use the same fitting.
- **Smooth tool and Smooth button** work on paths (simple-curve lines, pen paths): points move towards their neighbours and their handles line up (`SB.paths.smoothSubs`).
- **Effect designer:** every kind of change is listed in "Add a change" (the ones the screen's format can't show are greyed out with the reason); an animated change can happen several times in each cycle (× a cycle); In/Out ease, an animated effect's timing inside each cycle, and each change's own easing can be any ease or a custom curve (the curve pop-up), and a change's easing overrides the effect's.
- **Custom curve keeps the easing:** opening Custom curve on a keyframe shows the easing it has now (exact for the cubic ones, fitted for back, bounce, elastic and the spacing handle's power curve) and changes nothing until you edit it (`SB.curves.fromEase`).
- **Flip icons** redrawn: solid line, more room between the triangles and the line, a little bigger.
- **Copies of saved objects** are tagged: "copy of <name>" on the timeline clip and "Copy of <name>" (or "Part of <name>" for a layer inside it) in the panel (`SB.rigLib.copyInfo`).
- **Layer names width:** drag the grip at the right of the timeline's top-left corner (double-click: back to normal), kept per layout (`S.tlHead`); long names and deep nesting no longer push the buttons out.
- **Show only this** shows just the chosen layers (and what is inside them) in the timeline, without the groups around them.

## Round 21 changes

- **Timeline bar scrolls sideways** when it doesn't fit: mouse wheel, drag on empty space, or swipe; the edges fade to show there is more, and a thin scrollbar shows on hover.
- **Add in the bar editors:** the timeline bar's "Add" opens a small menu: Divider, Space (pushes the rest to the end) or Small gap. Spaces and gaps can be dragged and deleted like dividers (ids `space:…`, `gap:…`; the old single `space` is one of them now).
- **Layer colors in the timeline:** click a layer's icon chip in the timeline (or right-click › Layer color…) to pick a color for its row and clip, any color with "Other…", or "No color" to go back to its kind's color; right-click › Remove its color too. Works on several selected layers at once (`o.tlColor`, `SB.timeline.colorPick`).

## Round 22 changes

- **Row colors:** a layer's timeline color now tints its whole row (its name, its lane and its animation rows), not just the clip; the color picker has "Row and clip" or "Clip only" (`o.tlTint = false`).
- **Actions (an animation library per rig)** (`js/rig/actions.js`): a rig can hold several actions (walk, run, jump…), each with its own keyframes and length for the rig and everything that moves with it (bending and riding layers, controllers driving it). Switch, add (empty or from the current one), rename, duplicate and delete them in the rig's panel (Actions), from the "▶ Action" tag on the rig's clip, or from the Rig action button in the timeline bar. Unity and Godot get one animation per action (next to one per screen, so both ways work), Blender one FBX per action, Rive one animation per action.
- **Controllers in Unity and Godot editors:** a controller that drives something exports a grid of poses (the scene with the controller at each spot of its box or line) and a small script: drag the controller in Unity's Scene view (`StoryboardControllerPreview`, Assets/StoryboardStudio) or Godot's editor (`storyboard_controller.gd`, a tool script) and what it drives follows, blended between the poses. Their box shows as a gizmo / editor drawing only; in the game the exported animations hold the result. Shared Unity helper scripts now live in Assets/StoryboardStudio with fixed GUIDs, so importing several exports doesn't clash.
- **Interactive, and Rive export** (`js/ui/interact.js`, `js/io/rive.js`): File › Make it interactive picks the animation that plays first and what clicks, the pointer coming in or leaving, and keys play (then back to the start, keep playing, or stop at the end); "Try it" plays it with Rive's web runtime. Export › Rive (interactive) writes a .riv (runtime format 7: every screen and action is an animation of one artboard, layers are nodes with embedded pictures, bending layers are meshes with keyed points, a state machine with a trigger per interaction) and a web page that plays it and fires the triggers. Masks, effects, video and sound are left out of Rive.
- **Timeline bar arrows:** while the bar can scroll, arrow buttons at its ends scroll it (handy on tablets).

## Round 23 changes

- **Controllers work in the game (Unity, Godot):** a controller that drives something exports its pose grid and a runtime script that runs in the editor and in the game, after the animations each frame (Unity: `StoryboardController` on the prefab, [ExecuteAlways], LateUpdate; Godot: `storyboard_controller.gd`, a tool script with a high process priority). Move the controller node (by hand, from your own code, or from an animation) and what it drives blends between the poses, on top of whatever animation is playing. Pose grids are no longer written as animation clips.
- **Interactive mode** (`js/ui/interact.js`, top bar › Interactive) replaces the old dialog: the dock shows a graph instead of the timeline, like Rive's state machine. Cards are animations (each screen, each action of a rig); the Start pill points at the first; drag from a card's dot to another card for an arrow; "Anytime" holds arrows that work during every animation. Click an arrow (its chip) to set, with tiles, when it happens — a click, hover or leave on a layer (or anywhere), a key, when the animation ends, after some time — and how long the morph between the two animations takes (0–2000 ms, with an ease). Cards set loop/once and speed. **Mouse follow** makes a controller follow the pointer (over the stage or a layer, with smoothing), so a rig can look at the mouse. **Play** runs it right on the stage (`S.ixPlay`): clicks, hovers and keys go to the graph, actions of the same rig morph pose by pose through a track mixer (`SB.tracks.mixer`, nothing is stored), another screen cuts; Esc or Stop puts everything back. On phones the settings open in a sheet. `S.doc.ix = { start, states, links, follow }`; older setups carry over.
- **Rive export follows the graph:** one state per card (with its speed), Entry → Start, Anytime and card arrows as transitions, "ends" as exit time 100 %, "after" as exit time in ms, the morph as the transition's duration. Clicks and hovers on a layer are Rive listeners on invisible hit rectangles under that layer (or the whole artboard for "anywhere"), so they work in any Rive runtime; the web page only fires the key triggers. Mouse follow stays in the app.
- **Weights:** Paint weights and a new **Gradient** sit right under the selected bone's name; Gradient: drag a line on the stage, full weight where you start and none where you end (`SB.rig.gradient`, gradient dabs in `bind.paint`).
- **Bones with segments** get a "<bone> bend" controller at the bone's tip when you split them: drag it to either side and the bone curls that way.
- **Hanging layers** hang from the end of the bone's curve when the bone is bent, and re-simulate when the rig's controllers move.
- **Attached to a bone** looks like the controller cards: what it follows, a bone picker, detach; rig connection buttons are "Attach to a bone" and "Bend with a rig".
- **Physics panel** is shorter: three kind tiles (Body, Surface, Hang), Motion (weight, bounce, throw), the rest under More.
- **Layer right-click** shows only layer things (rig layers get Rig, controllers get Controller moves), with no icons in the main list; File no longer has "Make it interactive".
- **Timeline top keys:** one diamond per frame for all the layers shown; dragging it moves every keyframe at that time; moving a single layer's key makes its own diamond, and lining keys up again merges them.

## Phase 1 fixes (after round 23)

- **Unity controller script compiles:** the generated `StoryboardController.cs` had a real line break inside a C# character literal (`'\n'` written from a JavaScript template), which stopped every script in the project from compiling. It now splits on white space without character literals; the file is checked by compiling and running it (mono, with functional UnityEngine stand-ins) against the app's own values.
- **Controllers move in the game:** controller nodes were keyed in every exported animation (their pose-grid samples counted as "moving"), so the Animator / AnimationPlayer pinned them back each frame. Pose grids no longer count as animation, in Unity and Godot.
- **Controllers add on top of the animation:** links in local space (the default) export as "adds" (parts & 8): the runtime adds the controller's change to whatever the animation sets (and remembers what it wrote, so nothing piles up when the animation is paused or a target is not animated). Global links still replace the value. Checked in Godot 4.3 (paused and playing) and in the C# runtime: an animated bone at 30° plus the controller's +40° gives 70°, as in the app.
- **Controller-driven drawings:** frames a controller switches, and layers it shows, hides or fades, now follow it in the engines (Unity: sprite swap, GameObject active, color alpha on the `renderers`; Godot: `shows` / `fades` node lists). Switches take the nearest spot of the grid, like the app.
- **Timeline stays put while playing:** it no longer jumps a page when the playhead reaches the edge, and the time box in the bar is as wide as its widest text, so nothing in the bar moves as the numbers change (seconds and frames).
- **Shift-drag:** on the stage, Shift while moving layers (Select tool) or points (Points tool) keeps the movement level or upright, whichever is the main direction. Shift-click still adds or removes a layer from the selection; Shift-dragging an unselected layer adds it and moves.
- **Color pop-ups over dialogs:** pop-ups (palette, custom color, hex) opened under dialogs such as Project settings › Background, so presets and custom colors couldn't be clicked. Pop-ups now sit above dialogs.
- **Rive mouse follow:** the Rive export now follows the pointer: each followed controller gets a "Mouse follow" layer in the state machine with one pose per spot of its grid (9×9, or 9 for a line), number inputs "<name> x" / "<name> y", and invisible cells over its area whose pointer-enter listeners set them; the morph between spots is the smoothing. Works in any Rive player (no page script needed). Limits: it moves in steps of the grid (smoothed), and while following, the poses replace the animation of what the controller moves (Rive layers can't add); the export lists this as a warning.
- **Physics panel:** the three kinds (Body, Surface, Hang) are the same equal-width tile grid whether physics is on or off (with physics off, picking one adds it; Hang is greyed without a rig). Remove physics is a button under the panel, not inside More.

## Phase 2: workspace and rigging

- **Logo menu:** the logo (top left, with a small arrow) opens the file menu: new, open, save, import, saved objects, Export…, project settings, settings. The big Export button and the File button are gone from the top bar.
- **Interactions** moved out of the top bar into the timeline bar ("Interactions" button, after the rig action button); it turns the dock into the interaction board as before.
- **Big stage (F):** a small bar at the top right of the stage switches **Edit / Preview** (Preview hides every panel and plays: the interaction graph when there is one — clicks, hovers and keys work — or the animation looping; Esc or Edit stops it), turns **simple tools** on or off (the tool bar keeps select, brush, eraser, fill, hand, bones, text and shapes; "All" brings the rest back; also kept in preferences) and opens **the selection's menu** (or the stage menu) with one tap.
- **Touch:** besides pinch-zoom and two-finger pan, a quick two-finger tap undoes and a three-finger tap redoes; a long press still opens the context menu.
- **Rig steps:** the bars of the rig (Pose), the Bones tool and the Weights tool start with the same steps: **Bones · Pose · Weights** and **Controls** (new controllers that pose the rig, a bend controller for a segmented bone).
- **Weight painting:** Brush, **Smooth** (softens painted edges back toward the automatic falloff, for every bone under the brush) and Gradient; Add / Remove; size and strength (also `[` `]`, and Shift+`[` `]` for strength); the brush shows its strength as an inner ring; the selected bone's weight under the pointer shows as a percentage next to it; **Normalize** scales what was painted for the bone so its strongest painted spot follows it fully (100%); **Clear** removes the bone's painted weights. Weights at every point always add up to 100% across the bones (that part is automatic).
- **Controller points:** a link has **Between: Smooth / Snap** (Snap jumps to the nearest point: switches, frames, on/off); a single point can snap too (its checkbox while editing it). A designed controller lists its points: rename, place (across / down, −1…1), reorder, snap, delete. Unity and Godot exports honor Snap (parts & 16: the nearest spot of the grid) per driven layer, and "adds on top" is now decided per driven layer too.
- **Controllers from layers:** right-click a layer › Controller › Make it a controller: a controller at the layer's middle, sized from it; the layer moves with it (a Follow constraint), and it can drive other layers. Several selected controllers: Line up › In a row / In a column (right-click, or the Controller panel), evenly spaced around where they are; their rest moves with them.

## Phase 3: animation and reusable assets

- **Combine into one drawing** (right-click with several layers selected, or Ctrl+E): drawings and shapes become one drawing layer; every line stays where it was on the stage (shapes become paths), frames line up (frame 1 with frame 1…) and play like the animated drawing did. The top layer's transform, timing and animation carry on. It is reversible: **Split back into layers** (right-click the combined layer) puts the originals back exactly as they were (changes made to the combined drawing since are dropped). Text and pictures can't become lines: with them, Combine makes a group instead. The other layers' own animation, opacity, blend mode and effects are not part of the drawing (they come back with Split back).
- **Morph between layers** (select two or more shapes or drawings › right-click › Morph between these): makes one drawing named Morph whose frames are those layers (shapes become paths), one every second from the playhead, with Morph on each frame keyframe; the originals are hidden. Shapes with matching lines morph, others crossfade. (The old Shape library was removed.)
- **Between frames: cut, morph or crossfade** (a drawing's panel, or the curve button in the frames bar): with **Morph**, the lines of one frame move into the next frame's lines over the chosen length and ease, where a Frame keyframe switches it (frame library) or at the start of each frame (played frames). Morphing works when the two frames' strokes pair up one to one (same number, same kinds: lines, fills, paths; lines and outlines are resampled, paths split curves to match); otherwise those frames **crossfade**. The panel says how many frame changes can morph. Video, GIF, image and Lottie exports include it (Lottie: morphs as animated paths, crossfades as frame opacity). Unity, Godot and Rive switch frames without morphing.
- **Controllers from layers** (from Phase 2): right-click › Controller › Make it a controller; it connects to the animation like any controller (keyframe it, record it, drive layers with it, export it).

## Phase 4: interactions as rules (Web animation mode)

- **Interactive web animation** is a new project kind (Settings, the chip in the top bar, or when you open Interactions: "Make it a web animation" switches every screen). It allows everything, like Video. In other kinds the **Interactions** button in the timeline bar is greyed out and offers to switch.
- **Rules instead of a graph** (`js/ui/interact.js`, `S.doc.ix = { v: 2, start, rules }`): each card reads **When → If → Do**. Older projects' cards and arrows (and mouse follow) turn into rules automatically.
  - **When:** click / tap, press, release, hover, leave, pointer moves, drag (on a layer or anywhere), key, screen opens, animation ends, after a time, every frame.
  - **If:** the animation playing, its time, the pointer pressed / over a layer / its position, a layer's value (x, y, rotation, size, opacity, shown), a controller's position, a key held, the screen. Any number, with **All of them / Any of them**.
  - **Do:** play an animation (screen or rig action, with the morph length and ease, once or looping, start over or not), pause / resume / toggle, go to a time or the next / previous keyframe, move a controller to a point (animated), follow the pointer (a controller across its box, or a layer), drag the layer, go to a screen with a transition (cut, fade, slide, wipe, zoom, break apart; direction, length, ease), play an effect on a layer (any in, out or looping effect), set a layer value (animated or at once). Several actions per rule, reorderable.
  - **One-shot vs continuous:** follow and drag run while the rule holds (pressed, dragging, hovering, or while an every-frame rule's conditions hold); one-shot actions of every-frame and pointer-moves rules run only when the conditions start to hold, unless the rule says **Every time**; Play doesn't restart an animation that already plays unless it says **Start over**.
  - **Edit:** + Rule, click a card (or one of its chips) to edit it in the panel (on phones: a sheet), duplicate, delete, switch it off. A card shows what it uses that was deleted.
  - **Preview and debug:** Preview plays the rules on the stage, with a compact preview bar (what plays, its time, pause). Each card shows what last happened: "Ran 2× · played Wave", "Didn't run: “Idle is playing” is false (Wave plays)", "Click / tap was on Arm: it waits for Btn"; the panel keeps a short log.
  - **Flow board:** a second view shows the screens (live thumbnails, their rig actions, the start) with arrows for rules that go to screens or play animations; wheel or buttons to zoom, drag to pan, Fit.
  - **Screens:** deleting a screen that rules use warns and lists them; the rules then show what is missing.
- **Export › Web page (interactive)** (`js/io/webpage.js`): one HTML file with the player (this app's own engine, without the editor) and the project: everything in Preview works, including screen transitions, rigs, controllers, effects and morphs. **Rive** still exports what Rive can do (play rules with click / press / hover / leave / key / end / after triggers and an "animation is" condition, screen jumps as plays, controllers following the pointer) and lists what it leaves out ("use the web page export for those").
- The Big stage's Preview plays the rules too.

## Phase 5: Break apart

- **Break apart** (`js/effects/break.js`): the outgoing object or screen cracks into triangular pieces that fly off, spin, fall a little and fade. Settings: **intensity** (how many pieces and how far they fly), **direction** (left, right, up, down, or out from the middle) and **length** (and ease, for screens).
  - As a layer effect: Effects › Transitions out › Break apart (`breakOut`): the layer breaks at the end of its clip. Drawn by the renderer (`r.shatter`), so video, GIF, image and web-page exports show it; Lottie, Unity, Godot, Blender and Rive can't carry it (greyed out for those project kinds, listed as left out).
  - As a screen transition: an interaction's **Go to screen › Break apart** breaks the screen you leave over the one you go to (in Preview, Big stage preview and the web page).


## Round 27 changes

- **Layer right-click menus regrouped:** **Controller** (Make it a controller, Drive with a controller, Follow), **Rig** (Attach to a bone, Bend with a rig, Detach) and **Physics** (Body, Surface, Hang from a bone, Remove physics). Added by `js/rig/ui.js` (`layerMenus`); `SB.menus.extra` functions may now return several items.
- **Toggle controllers** (select several layers › right-click › Controller › Make a toggle controller): one left–right controller with a point per layer; at each point only that layer shows (opacity 1, the others 0; held, no fading), e.g. mouth shapes. Right-click another layer › Controller › Add to the toggle "name" to add it. The controller's panel lists the points: change which layer a point shows, show a point, reorder, remove, add a layer. Data: the controller's `toggle` (layer ids) and `points`; each layer gets a `drv` link with `toggle: true` (`makeToggle`, `rebuildToggle`, `showToggle` in `SB.rigUI`).
- **What is this animation for?** tiles: centred, 3 on the top row and 2 below (2 per row on phones).
- **Timeline groups:** the open/close arrow sits right after the group's name.
- **Shape library removed.** The Between-frames controls moved to `js/ui/framemorph.js`, which also adds Morph between these.
- **Frames strip:** right-click a frame for Copy drawing, Paste as a new frame, Paste over, Duplicate, Move earlier/later, Rename, Delete; drag frames to reorder them (a marker shows where it lands; frame keyframes follow). After clicking in the strip, Ctrl+C / Ctrl+V / Ctrl+D copy, paste and duplicate frames; Shift+D duplicates the current frame anywhere (Ctrl+Alt+C / Ctrl+Alt+V copy and paste frames anywhere). All in Settings › Shortcuts › Frames.
- **Drop shadow size:** grows the shadow around the layer's shape (0–80).
- **Selection box follows animated size:** when width/height are keyframed, the box and side handles use the size at the current time (`scene.bounds` uses `viewOf`).
- **Properties panel width:** drag its left edge (desktop, and tablet when open), 220–640 px, kept in settings; double-click the edge to reset. Long text and long names wrap instead of scrolling sideways.

## Round 28 changes

- **Morph per keyframe** (frame library drawings): right-click a Frame keyframe › **Morph to the next keyframe** (and **Morph ease**). The drawing morphs from that key's frame into the next key's frame over the whole time between the two keys, with that ease; the frame row shows a thick bar for it. Data: `k.morph = ease name` on `o.tracks.frame` keys (`SB.frames.change`); older files' layer-wide morph moves onto the keys when opened (`SB.frames.morphToKeys`). Older played-frame morphs still play. Lines that don't match one to one crossfade. Lottie exports both.
- **Start dialog:** the "Start your animation" card is gone; when the tool opens on an empty project (and on New project) one dialog asks what it is for (pick a tile) with **Start**, **Start drawing**, **Add text** and **Open the example**. Double-click a tile to start with it. (`SB.targets.ask(null, { start: true })`; tests open `index.html?nostart` to skip it.)
- **Timeline bar per format:** each format hides some buttons by default (`LIST[k].bar` in `js/model/targets.js`): Interactions only shows for Interactive web animation; voice recording is hidden for Lottie, Unity/Godot and Blender. The bar's ⋯ editor shows and hides buttons for the current format (`S.tbar.hiddenFor`).
- **End of the animation:** a flag at the end of the ruler: drag it to change the length (snaps to frames and keyframes), double-click it to type the length.
- **Groups can be stretched or shortened:** drag a group clip's right end. Later: the layers inside that reached its end grow with it. Earlier: the layers keep their length and the group shows less of them (`o.trim`; `tree.normalize` keeps a trimmed group shorter than its layers).
- **Copy and paste keyframes from several layers:** keyframes copied from more than one layer (or pasted while their layers are selected) go back onto their own layers at the playhead; from one layer they go onto the selected layer. Morph settings come along.
- **Unity:** the controller's gizmo sphere is bigger (`Mathf.Max(0.13f, …)`) so it is easier to grab.
- **Big stage:** drag the line above the timeline to make it taller or shorter (kept in settings, `S.miniH`).
- **Effects:** new **Directional blur** (length and direction in degrees: the layer smeared along that line, `r.dblur`, drawn in `js/render/scene.js`). **Glow** has a **Color** (starts as the layer's own color; effects may have an `init(e, layer)`).
- **Interactions can drag a rig:** a Drag action on a rig (or WHEN Drag on any layer on it) has **Part**: the bone you press on (default), the whole rig, or a set bone. A bone's end follows the pointer and the bones above it bend to reach it (IK, `rig._ixB`, only while previewing or in the web page).

## Round 29 changes

- **Start dialog:** picking a format closes it right away (the Start drawing / Add text / Open the example row is gone).
- **Interactions:** no "No rules yet" card on the board; the Interactions section of the panel says it (with Add a rule).
- **Between frames section and button removed:** morphing is only set on keyframes (right-click a Frame keyframe › Morph to the next keyframe, and Morph ease). `js/ui/framemorph.js` now only adds Morph between these.
- **Directional blur shows on the stage:** plain layers didn't get the isolated pass it needs (`drawLeaf`'s `iso` now includes `st.dblur`). It is worked out on a ½ or ¼ size copy, as are big drop-shadow blurs (`softened` in `js/render/scene.js`).
- **Faster stage:**
  - The faint copies of layers hanging past the canvas edge used to render the whole scene again, effects included, every frame; now only those layers, without effects, and not while playing (`js/ui/overlays.js`). In a test scene a frame went from about 740 ms to 85 ms.
  - While it plays, or something is dragged, slow frames lower the stage's resolution (down to 35%, `SB.view.q`); it is sharp again as soon as it stops. Exports always render at full size.
  - Big pictures drawn small use halved copies made once (`scaled` in `js/model/types/media.js`); exports use the originals.

## Round 30 changes

- **Interactive web animation** says what it limits: nothing in the interactive web page it exports; only the Rive file leaves out filters, glow, shadows, masks, video and sound.
- **Directional blur is smooth:** made by doubling (each pass adds the picture to itself shifted, ½ + ½), so 2ⁿ copies take n passes with no 8-bit banding; only very long smears use a ½-size copy.
- **Rig lock** (Rig section of a layer on a rig; replaces "Clicks: pose the bones"): the rig moves the layer, so a drag on it poses the bones (it pulls the bone it is on, or the nearest one for bending layers) instead of moving, turning or scaling it; no handles, nudging or group moves. You can still select it, draw on it and right-click it. It turns on by itself when a layer is attached to a rig (`o.rigLock`, set in `SB.rig.bindTo`; old "locked" bound layers become Rig lock). Its own icon (a bone with a lock) and a ? that explains it.
- **Groups can be cut at the front:** drag a group's left end. Later: it hides the start of its layers (they keep their start). Earlier: layers that began at its start begin earlier too, keys staying put in time. Both ends use `o.trim` (`tree.normalize` keeps a trimmed group inside its layers).
- **Screen size by dragging:** with the Screens tool (or a screen picked by its name) the screen has a box with handles; drag an edge or corner to change its size. From the left or top its layers stay where they are on the board.
- **Recent projects and examples** (logo menu): Recent projects lists the last 8 projects you saved or opened (a copy is kept in this browser). Examples opens projects from the app's `examples/` folder; Save as an example file… makes one. Saved objects shows example objects from the same folder (Place here, edit a copy, add to my saved objects) and each saved object can be downloaded as an example file. List examples in `examples/index.js` (`SB.examples.add({ name, kind: 'project' | 'object', file })`); example files are small scripts (`SB.examples.data(file, data)`) so they load even from a folder (file://). `js/io/examples.js`. Example objects don't carry pictures.
- **Onion skin on the ruler:** with onion skin on and a drawing selected, a band around the playhead shows how many frames before and after; drag its ends.
- **Timeline bar:**
  - New buttons: Back one frame, Forward one frame, Onion skin.
  - A smaller default: Frame view (with Whole frames inside), Record voice, Record motion, then centered Back / Play / Forward and Auto key (with Keyframe, Next key, Previous key and Snap to keys inside), then Zoom.
  - Layouts (Settings › Project › Timeline bar, or the bar's ⋯): changes with the format (the default; Interactions only for the interactive web, no voice for Lottie, Unity/Godot and Blender), the same for every format, Adobe Animate (Flash), Premiere Pro, OpenToonz, Simple animation, Every button, or My default (⋯ › Save as my default). Changes you make are kept per layout; Reset goes back to it. `index.html?bar=flash` picks one from the address.
  - The editor shows a group with the icon it shows in the bar, and stays where you were in the list when you change something.

## Round 31 changes

- **Drawing frame by frame with Auto key:** on a drawing whose frames are picked with keyframes, with Auto key on, drawing where no Frame keyframe sits at the playhead makes a new blank frame and keys it there; the start gets a keyframe showing the first frame. Draw, move the playhead, draw again: a storyboard or a frame-by-frame animation (`SB.frames.autoFrame`, called by the brush and the pen).
- **Bar layouts:**
  - Timeline bar layouts no longer change with the format. OpenToonz is the default: Previous key sits inside Back one frame, Next key inside Forward one frame. Interactions is in every layout. Also Storyboard Studio, Adobe Animate (Flash), Premiere Pro, Simple animation, Every button.
  - The tool bar has layouts too: Storyboard Studio (default), Adobe Animate (Flash), Photoshop, OpenToonz, Simple.
  - Pick them in Settings › Appearance › Bars, or in a bar's editor. Your changes stay with each layout; **Save as a new layout…** keeps the bar as a layout of your own (listed with "(yours)", deletable). Kept with the preferences (`S.tbarLayout`, `S.tbarEdits`, `S.tbarCustom`, `S.railLayout`, `S.railEdits`, `S.railCustom`).
- **Layer colors** in Settings › Project are a grid of small cards (light and dark color in each).
- **Start dialog:** a simple one: Size (common sizes, each with a little screen in its shape, or Custom…) and Made for (each format with its icon and what it leaves out), then Start. The interactive web line is now: "Interactive web page with clicks, hovers and drags. Rive skips effects and video."
- **Welcome** (only on the first visit; Settings › Appearance › Show the welcome again): pick a style (Storyboard Studio, Adobe Animate, OpenToonz, Premiere / After Effects, Simple), shown as its tool bar, timeline bar and a few shortcuts, plus the theme; then See an example or Start. `js/ui/welcome.js`.
- **Examples:** the logo menu has one Examples list; the built-in tour (Open the example before) is its first entry.
- **Reset rig** (right-click a rig): every bone back to its rest pose (keyed at the playhead when the pose is animated or Auto key is on).
- **Transition preview:** the ▶ on a timed effect or transition (in the panel, or right-click its block in the timeline) runs the playhead over it once and puts it back; adding a transition previews it by itself (`SB.fx.preview`).
- **Effect blocks in the timeline rows:** right-click for Settings… (its controls in a pop-up), Preview, Turn off/on, Delete.
- **More interaction controls:**
  - IF: Variable (compare a number), Layer is shown, Drawing frame is, Chance (a % of the times), Rule ran (how many times).
  - DO: Change a variable (set, add, flip 0/1), Show / hide a layer (or switch), Show a drawing frame (a number, next, previous, random), Wait (the actions after it run later), Open a link.
  - Variables start at 0 each time the preview (or the web page) starts. These run in the preview and the exported web page; the Rive export doesn't carry them.

## Round 32 changes

- **Morph ease › Custom curve…** opens the curve editor (it did nothing before). It edits the morph's own curve (`k.mbz` / `k.mbzp`, the keyframe's normal ease stays as it is); its ▶ plays the morph on the stage.
- **Interactions button** shows in the timeline bar only on screens made for Interactive web animation (in every layout).
- **Start dialog:** its two dropdowns show pictures: each size as a little screen of that shape, each format with its icon and one line about it.

## Round 33 changes

- **A controller can morph a drawing between frames:** in a layer's controller link (Controls), when its points show different drawing frames, **Morph between frames** makes the lines of one frame morph into the other as the knob moves between the points (lines that don't match crossfade). Off: the frame switches halfway. `L.morph` on the link; `SB.controls.frameMorph` feeds `SB.frames.change`, so Lottie exports it too.
- **Design your own… starts from the controller as it is:** a left–right controller opens as a left–right line with its Left, Center and Right points (and the poses recorded on them stay).
- **A controller's name can be moved:** double-click its name tag on the stage and drag (`c.labelOff`).
- **Drawings start in Hold** (the frame library: a frame shows until a Frame keyframe picks another); "Pick with keyframes" is now called Hold and is first in the list. The built-in example's looping drawings say Loop.
- **The Drawing section** of a drawing's panel (Brush, Pen, Fill… buttons) is gone.
- **Bars:** the Rig action menu is in the OpenToonz (default), Adobe Animate and Every button layouts (it shows when a rig is on the screen); Every button has every button (Back/Forward one frame and Onion skin too). The tool bar has an **Every tool** layout.
- **Rounded boxes:** Shape › Corners › Round % (0 = square corners, 50 = a pill), can be animated (`radius`).
## Round 34 changes

- **Handle shortcuts (Edit points):** hold **Shift** while dragging a bezier handle to keep it flat or upright. **Shift+Ctrl** (⌘ on Mac) turns it in 45° steps and keeps its length. **Alt** still moves one handle on its own. The Points bar hint lists them.
- **Transform a drawing frame:** the drawing bar has a new **Transform** button. It works on the frame you see, or on every frame when *All frames* is on. In Edit points it works on the selected parts only.
  - **Scale %** and **Turn °** sliders update live.
  - **Flip** left–right or up–down.
  - **Lines → fills** turns each line into a filled shape of the same width and color, with round ends and joins (like *Outline stroke*). Closed lines become rings. Use Edit points to reshape the result.
  - This changes the drawing itself, not the layer's transform. One undo step undoes it.
- **Controllers with removed points:** when you delete the middle point of a controller in the designer:
  - The layer blends only between the points that are left.
  - The first pose moves to the nearest point that has no pose yet.
  - The knob rests on a remaining point instead of between two of them.
  - States of deleted points are ignored straight away. Linking a layer to a controller with no middle point records its first pose on the nearest point.
- **Convert a multi-frame shape:** *Convert to editable path* now turns the layer into a drawing and keeps every frame. Each frame gets the shape as a path, plus that frame's own lines, name and play mode. If the shape's size or colors are animated, each frame takes the shape as it looks when that frame first shows.
- **Fill brush:** the Brush bar has a third mode, **Fill**. You draw solid filled shapes with no outline, like Blender's solid fill brush. The fill shows while you draw. When you let go, it becomes a closed, editable bezier path. Smoothing applies.

## Round 35 changes

- **"This frame" box:** with the Select tool, pick *This frame* in the drawing bar. The drawing then gets a dashed box labelled "This frame only", and only the frame you see changes. *All frames* keeps the usual layer box, which changes the whole layer.
  - Drag inside the box to move.
  - Drag a corner to resize. The proportions stay the same; hold Shift to resize freely, or Alt to resize from the middle.
  - Drag a side to stretch.
  - Drag the round handle to turn. Shift turns in 15° steps.
- **Transform box in Edit points:** the Transform button now toggles the same box around the selected parts. A new **Line → fill** button turns the selected lines into filled shapes. The code is in `js/tools/framebox.js`.
- **Width tool (W):** like OpenToonz's pump tool. Brush over part of a line to make that part thicker, or thinner with the *Thinner* mode or by holding Alt.
  - Each line keeps its widths as a profile along its length: `s.wp`, or `sub.wp` for each part of a path. Editing the points keeps the profile.
  - *Even widths* resets the frame.
  - Width profiles render with round ends and carry over to *Lines → fills*.
- **Pull tool (U):** drag near a line or shape to pull that part of it. Points closer to the pointer move more, with a smooth falloff. Dragging the middle of a long curve adds a point there so the curve bends. Both tools are in `js/tools/sculpt.js`.
- **Combine parts:** in Edit points, select two or more parts and click **Combine**. Lines count with their width.
  - **Join into one shape**
  - **Subtract the front parts**
  - **Keep only the overlap**
  - **Remove the overlap**

  The result is an editable path in the place and color of the back-most part. Sharp corners stay sharp and curves are refitted. Uses `vendor/polygon-clipping.min.js` (MIT); the code is in `js/render/bool.js`.
- **Eraser modes:**
  - **Hide** (the old eraser) is non-destructive: the lines stay whole underneath.
  - **Cut** really cuts. Lines and paths split into separate pieces, keeping their width profiles. Shapes and fills lose the erased area.

## Round 36 changes

- **Box follows the drag:** while you drag the box, it now moves with the shape. Before, the change was applied twice, so the box drifted.
- **Edit points box, no Transform button:**
  - Click a shape (not a point) and its parts get the box.
  - Pick several points (Ctrl-click, Shift-click or box-select) and the box goes around just those points. Resizing or turning moves those points and their handles.
  - One point alone has no box, so you edit only that point.

  The box handles sit just outside the points, so the points stay clickable.
- **Ctrl+J / Ctrl+Shift+J:** like Photoshop. In Edit points, Ctrl+J copies the selected parts to a new layer above, and Ctrl+Shift+J moves them out. With a layer selected in Select, Ctrl+J duplicates it. The *New layer* button in the Points bar offers both.
- **Cut eraser:**
  - Each piece left after a cut is now its own part, so you can move it separately.
  - Parts the eraser missed are left exactly as they were.
  - Slivers are dropped, and the eraser line is simplified before cutting, so edges come out clean.
  - The eraser has its own **Smoothing** and **Stabilize** (rope) settings in both modes.
  - Combine also drops slivers.
- **Smooth curves:** bezier curves are now split into at least 12 steps (more for long ones) wherever they are turned into lines: hit tests, outlines, widths, tapers and draw-on. Before, they could look faceted when the drawing was scaled up or zoomed in. Straight segments stay a single step.

## Round 37 changes

- **Edit a rig without moving what's attached:** dragging joints with the Bones tool used to move the attached layers. Now the layers that bend with the rig or follow a bone stay exactly where they are.
  - It works by re-binding each attached layer at the current pose and moving its bone lines, for the automatic weights, to the new bones.
  - Deleting and re-parenting bones work the same way (`SB.rig.editSnap` / `keepAttached`).
- **Free (floating) bones, like Blender:**
  - **Delete bone** (also the Delete key in the Bones tool) removes only that bone. Its children stay where they are and hang on its parent. *Delete with its children* removes the whole branch, as before.
  - A bone's new **Parent** menu re-parents it, or sets it to none, keeping its place. When its start isn't on the parent's tip, it becomes a free bone with offset `ox`, `oy` in the parent's end frame: good for ears, eyes and hair.
  - A free bone is drawn with a dashed line to its parent, and you can drag its start dot.
  - Exports read the bone matrices, so Godot, Unity, Blender (FBX) and Rive carry free bones as normal child bones.
- **Morphs in game and Blender exports:** Unity, Godot, Blender (FBX) and Rive can't morph lines.
  - Their exports now save each morph as **in-between pictures**. You choose how many in the Export dialog's new **Morphs** setting: 0 to 12, default 3.
  - The pictures are named like `Frame 1 to 2 50%`.
  - Lottie and the web page still morph the real lines.
- **Bone list keeps its scroll:** picking a bone in the panel no longer jumps the list back to the top. Inner lists of the panel keep their scroll position.
- **Weight gradients reworked:**
  - **Old behaviour:** a gradient only tilted the automatic distance weights, so the result changed sharply in the middle, and stacking gradients piled up.
  - **Now:** a gradient sets the bone's weight directly, easing it toward 100% (Add) or 0% (Remove). It is full at the line's start and has no effect past its end, so the in-between values blend evenly over any length. Each gradient builds on the previous ones, and the other bones share what is left in the same proportions.
  - Strength 50% and up is full strength.

## Round 38 changes

- **Grab bones by their body (Bones tool):**
  - Drag the start part of a bone to move it. A connected child becomes a free bone that still follows its parent; a root bone just moves.
  - Drag near its tip (the last 40%, or anywhere with Alt) to turn it around its start. Shift turns in 15° steps.
  - A click selects the bone in the panel.
  - The pointer shows what a drag will do: a move cross, a turn arrow, or a hand on joints.
  - Attached layers stay where they are, as with joint drags (`SB.rig.editSnap` / `keepAttached`).
- **Auto-fix weights:** a new **Auto-fix** button sits in the Weights bar and under the selected bone in the Bones list. Each press (up to ×4) goes over all the weights of every layer bending with the rig:
  - Each point takes in the weights around it, so hard edges and stray patches soften, and leftover weights under 2% are dropped.
  - Your painting is kept underneath: you can paint on top, press again for more, or use **Undo fix** to go back.
  - Stored as `bind.relax`. Results are cached per point, and Godot, Unity and FBX exports use the same weights.

## Round 39 changes

- **Goal curve (Weights tool) replaces Auto-fix:**
  - **How to use it:** pose the rig where it looks wrong, pick *Goal curve*, and draw how the bent edge should run. The line is smoothed like a pencil line and keeps sharp turns.
  - **What happens:** each edge point near the line (within **Reach**) gets bone weights solved so its bent position comes as close to the line as the bones can take it. The solve stays near the old weights and runs on the simplex, so weights never go below 0 and always add up to 1.
  - **Smooth result:** neighbouring answers are evened out, and points past the line's ends are left alone.
  - **Rest pose:** it can't change, because no bone has moved there.
  - **Storage:** fixes are kept as `bind.goals` (`[x, y, r, {bone: weight}]`) and blend in on top of the painted weights. Exports use them too. *Clear fixes* removes them.
  - **Limit:** weights only mix where the bones take a point, so a shape the bones can't reach (for example, rounding the inside of a sharp elbow) is matched only as far as possible. For more, add a bone or split the bone into segments.
- **Weight tools in one menu:** the weight tools (Brush, Smooth, Gradient, Goal curve) are one dropdown button with icons.
- **Alt-drag makes a copy:**
  - With Select, Alt-drag copies a layer in place and drags the copy. Ctrl-click picks a layer deep inside a group, and the pivot moves only in *Move pivot* mode.
  - In Edit points, Alt-drag copies the parts within the same drawing.
- **Copy to frames:** a layer's right-click menu has *Copy this drawing to frames…* (or *Copy the selected parts to frames…*). It adds to the picked frames, or replaces what they have.
- **Fill bucket:** the barrier map is now the lines as drawn, including wobble and thin ends, plus a gap-closing middle line. The fill crosses the closed gaps, then tucks under the drawn line, never past it, so there are no gaps or leaks.
- **Make editable path** keeps the brush look: texture, thin ends, wobble and width profile.
- **Eraser always cuts** (the *Hide* mode is gone).
  - The cut uses the eraser line exactly as drawn (its soft curves) at its width.
  - Lines are cut where their round ends would poke into the erased area, so no ends show inside it.
  - Leftover crumbs are removed.
  - Shapes lose the erased area, which is built from short overlapping pieces so long wiggly strokes work.
  - The eraser now works in every target.
- **Sculpt tool sizes:** Smooth, Width and Pull sizes are in drawing pixels, so the circle grows when you zoom in, like the brush.
- **Adding physics part-way:** physics added part-way into a layer is keyed off at the start and on from that frame.
- **Sketchy lines draw on:** draw-on and draw-off now work with the *Sketchy lines* texture, and with bones bending them. The texture gets the trimmed or bent lines.
- **Removing effects:** the layer menu has *Remove an effect ▸* (each one, or all). Right-clicking an effect's row name in the timeline opens its menu.
- **Controllers in Edit points:** controllers can be dragged with Edit points too.
- **Shift adds to the selection:** with Shift held, the pointer shows a plus over things it can add: layers, parts, motion paths, and timeline rows, clips, keys, effect blocks and frames.
- **Pull, Width and Smooth with Auto key on a Hold drawing:** away from the start, these tools first copy the shown frame to a new frame keyed here. The start keeps showing the original.
- **Default timeline bar:** previous and next frame now sit inside the previous and next keyframe buttons.
- **Default tool bar:** Fill is grouped under Brush, and Width and Pull under Smooth.

## Round 40 changes

- **Arrow keys (default shortcuts):** arrows move the selected layers or points (1 px; Ctrl: 10 px). Shift + ← → steps one frame back or forward, Shift + ↑ ↓ jumps to the previous / next keyframe (Alt + ← → still works). With nothing to move, ← → step frames. All of them can be rebound in Settings › Shortcuts.
- **Lasso weights (Weights tool › Lasso):** draw a loop around an area. *Add*: the bone moves everything inside fully (100%). *Remove*: the bone moves nothing inside (0%). *Only here*: the bone moves the inside and nothing outside. Alt does the opposite of Add / Remove. *Soft edge* eases the weight across the loop's edge; *Strength* below 50% goes part of the way. A lasso is stored with the painted weights (`['l', v, soft, points, only, order]`); lassos and gradients apply in the order they were drawn, and the other bones share what's left in the same proportions.
- **Tween to frame by frame:** right-click a layer (or several selected keyframes) › *Tween to frame by frame…*. Pick *Hold each picture N frames* (on 2s, 3s…) or *A number of pictures*. Every animated value between the first and last keyframe (or the selected keyframes) is sampled at those times and kept as held keys, so the motion steps like drawn animation. Undo brings the smooth tween back.
- **Pen pressure:** drawing with a graphics tablet or stylus changes the line's width with pressure (a width profile, the same kind the Width tool makes, so it can be edited later and survives *Simple curve* and *Make editable path*). Each brush has *Pen pressure %* (0% ignores it). Once a pen is used, the brush bar shows a *Pressure* switch.
- **Brush editor, redone:**
  - A test pad: draw on it with the mouse, a finger or a pen to try the brush (pressure works there too).
  - The brush's *Kind* is a set of picture tiles: Smooth, Pencil, Chalk, Marker, Soft edge, Dashed, Sketchy, **Picture**.
  - **Your own pictures:** *Your picture…* adds an image (PNG with a see-through background works best; scaled to 256 px). It follows the line as *Copies along the line* (Illustrator's scatter brush: spacing, scatter, size change, random turn, turn with the line), *Stretched along the line* (art brush), *Repeats along the line* (pattern brush) or *Texture inside the line* (grain). It takes the line's color or keeps its own. Five starter pictures come with it, and new brushes Leaves, Stars, Dry brush, Rope and Boiling ink.
  - Pictures live in this device's brush library and are copied into the project when a line uses them (`doc.brushTex`), so the drawing keeps its look anywhere. Bent pictures are drawn without seams (strips are merged by their see-through-ness, not stacked).
  - **Animated lines:** *Boil* (redraws by hand a few times a second), *Marching dashes*, *Pulse* (a wave of thickness), *Flow* (the picture or grain slides along). Speed and Amount. They play in the app, videos, GIFs and web pages; game engines and Lottie get the still line.
- **Timeline bar:** *Storyboard Studio* is the default layout and looks like OpenToonz, with previous / next frame inside the previous / next keyframe buttons (also in *Simple animation*). The old default (saved as OpenToonz) moves to Storyboard Studio once. *OpenToonz* now has every button on its own. *Every button* shows every button, in groups between dividers. The Interactions button shows in every project (it offers to switch the project to interactive web).
- **Big stage with the properties panel:** press I, use the Properties button by the play controls, or the ☰ menu. The panel opens beside the stage (desktop), slides over it (tablet), or fills the small dock (phone) — and Big stage stays on.
- **Collapsible animation rows:** every group header in a layer's animation rows (Effect timing, Transform, the layer's own, each effect) folds with its arrow or by clicking its name; Alt-click folds or opens all of the layer's groups. A folded group shows its keyframes on the header.
- **Effect timing fixes:** a turned-off effect stays in *Effect timing* (dimmed), so it can be turned on again there. Each row has an eye (on / off) and a gear (its settings, the same as in the panel); double-click an effect block for its settings. Turning on/off from the menu or the panel is one action (an animated on/off gets a key).

## Round 41 changes

- **Start screen (Interactions):** with several screens, the Interactions panel has *Start screen*; *Starts with* then lists that screen's animations. Right-click a screen on the flow board › *Start the animation here*.
- **Shapes keep a shape per frame:** a shape layer with several frames stores each frame's own kind, size, corners, fill and outline (`frame.shp`). The frame on screen is edited through the layer's usual controls; switching frames swaps them, and every undo step keeps them all. Animated values keep their keyframes. New shapes start in *Hold* (keyframes pick the frame), like drawings. Shape frames can morph (their outline morphs too) or crossfade.
- **Weights › Smooth › Even out** (the new default): every bone's share moves toward the average nearby, so a 100% edge comes down and a 0% gap fills in. It works on painted, lasso and goal-curve weights (it is kept like goal-curve fixes, so *Clear fixes* removes it). *Undo paint* is the old smooth.
- **Goal curve:** *Freehand* or *Straight* (drag from one end to the other); Shift makes the line level or upright, in both. *Smoothing* and *Stabilize* steady the drawn line, and *Smooth result* makes the fixed edge rounder and cleaner (less exact).
- **Edit points:** a drag on a selected brush line or fill now moves the part (*Move*); *Bend* in the bar brings back dragging its points (with Soft edit). With nothing picked, the box holds the whole frame, as *This frame* does. Arrows move the selected parts (or, with nothing picked, the whole frame's drawing), not the layer; the same with Select when *This frame* is on.
- **Pen pressure with textured brushes:** dashed and sketchy lines with changing width (pressure, thin ends, the Width tool) keep their texture: they are drawn in short pieces, each as wide as the line there. The marker keeps its see-through look.
- **Line motion keyframes:** a drawing with animated lines has *Line motion* in its panel and timeline: *Speed %* and *Amount %* can be keyframed (speed is summed over time, so changing it never jumps; 0% amount stops the motion).
- **Blank keyframe** (Shift+K; F7 with the Animate keys; a new button in every timeline-bar layout): an empty frame shown from the playhead on; the start keeps what it showed.
- **This frame copy / paste:** with Select and *This frame* on (or Edit points with nothing picked), Ctrl+C / Ctrl+X copy the drawing of the frame shown, not the layer. Ctrl+V pastes it into the selected drawing's current frame, where it was.
- **Controllers:** each controller has *On* (keyframeable `ctrl:on`, in its panel, timeline row and right-click menu); off, its layers show their own animation and it is drawn faded. Each controller link in a layer's panel has its own on / off check.
- **Morph fixes:** frames whose lines moved (same number of points) now morph to where they are; the morph cache keyed on point counts only, so it kept the old place. Morph keyframes and controller morphs work on shape layers too.

## Round 42 changes

- **Godot: one Sprite2D per layer.** A layer is a Node2D with one Sprite2D "Picture". Its drawing frames are cells of one sheet (`hframes` × `vframes`), and the animation switches `frame` (an int, discrete). Controllers that switch drawings set `frame` too (`frame_nodes` / `frame_states` in `storyboard_controller.gd`).
- **Atlas:**
  - **Godot:** every layer's sheet (and every mask and bending layer's picture) is packed into one atlas PNG, `sprites/<name>-atlas.png`, with more pages only past 4096 px. Sprites use `region_rect`; bending Polygon2D layers use UVs into the atlas.
  - **Unity:** sprites stay one PNG per frame (so bones and weights keep working), and `<name> Atlas.spriteatlas` (a Sprite Atlas over the Sprites folder) packs them into shared textures in play mode and builds.
- **Godot controllers show in the editor:** every controller gets `storyboard_controller.gd` (`@tool`). It draws its knob, its box, line or circle (or just the knob when it moves freely), in its own color and with its name, on top of the pictures. Ones that drive nothing have `weight = 0`.
- **Unity controllers in the editor:** `StoryboardController` also follows the controller while you drag it in Edit mode (an editor update hook, plus `OnValidate`), so morphs and switches it drives show without pressing Play.
- **Morph in-betweens per morph, all of them:** the export's *Morphs* setting is per morph. Every in-between picture now shows, each at its own moment, even when a morph is shorter than a few frames of the export. The picture keys are exact times (`track.fev`, `SB.engines.picKeys`), not one per exported frame. Shape layers morph in exports too.
- **Animated lines → a loop of pictures (Unity, Godot):** the export has *Animated lines: A loop of 4 / 6 / 8 / 12 pictures*. A drawing with lines drawn by an animated brush becomes that many pictures playing 12 times a second (with the layer's *Line motion* speed and amount).
- **Brush editor kinds:**
  - **Solid** (Smooth, Soft edge, Marker), **Texture** and **Broken line** (Dashed, Sketchy). Each kind shows only its own choices; size, thin ends, wobble, pressure and animation are shared.
  - **Texture** lists the grains (Pencil, Chalk), the starter pictures, your pictures, *Your picture…* and **From the stage…** (pick a drawing, shape or text: its frame as it looks now becomes the picture).
  - *How the texture is used*: inside the line, copies along it, stretched along it, or repeating along it. Pencil and chalk inside the line keep their classic look; any other use turns them into a picture brush.
- **Brush files:**
  - *Import…* and *Export…* in the brush editor read and write a brushes file (`{ "app": "storyboard-studio-brushes", "v": 1, "brushes": [...], "textures": { id: { src, w, h, name } } }`). Import also takes the brushes kept in a project file.
  - **The project's brushes folder:** *Keep in this project* stores a brush in the project file under `doc.brushes` (its pictures in `doc.brushTex`). Opening the project adds those brushes to yours. You can also paste brush entries into that list in the file by hand. Edits to a kept brush are saved into the project when the editor closes.

## Round 43 changes

- **Bake into frames** (right-click a drawing layer, or a frame in the frames bar): its morphs and animated lines become real frames of its frame library, each held by a Frame keyframe (`js/model/framebake.js`, `SB.frames.bake(o, { morph, lines })`).
  - *Morphs:* the number of in-betweens for each morph (default 4). In-betweens are named like `1→2 50%`. They switch at the same moments as the morph's ease, so the timing stays.
  - *Animated lines:* the number of poses in each loop, at 12 a second (default 8). Each pose is the line held at one moment (`bs.an.fz`, the line's frozen time; `strokes.js` draws a frozen line at that moment). A held line no longer counts as moving, so exports don't loop it again.
  - Undo brings the live morph and moving lines back.
  - Shape layers need *Convert to editable path* first, because a shape morphs its own outline.
- **Trim loose ends (Ctrl-drag with the Brush or the Eraser):** every line the drag crosses loses the piece between its two nearest crossings with other lines, or its end. Overhangs past a corner vanish in one stroke (`js/tools/trim.js`).
  - A tap removes the line under the pointer back to its crossings.
  - A line that crosses nothing goes away whole.
  - Bezier paths are cut exactly on their curves (no refit), and closed outlines open up between two crossings.
  - Width profiles follow the pieces, and fills linked to the lines refresh.
  - While Ctrl is held, scissors show by the brush cursor, and the drag shows as a dashed red line.
- **Lottie mode removed:** *Web animation (Lottie)* is gone from the mode lists, because it was the same as *Interactive web animation*. Projects saved in Lottie mode open as web. The Lottie export in the Export dialog is still there. The mode picker now shows its four modes in two rows of two.
- **Unity controllers you can see:** every controller now gets the `StoryboardController` component, not only the ones that drive poses. Its gizmo draws in the Scene view in the controller's color:
  - a box (free);
  - a left–right or up–down line with end ticks (horizontal / vertical);
  - or a circle (dial);
  - plus the knob and its name.
- **Morph + animated lines export fix:** a drawing with both a morph and animated lines now gets every picture it needs in Unity and Godot (the line-loop pictures of its frames and the morph in-betweens).
  - *Animated lines* now defaults to a loop of 8 pictures, so moving lines move in Unity and Godot unless you pick *Keep still*.
  - A pose landing exactly on a frame boundary no longer picks the pose before it.
- **Godot sheets** use a near-square grid and scale down to fit 4096 px, so long frame lists stay inside the texture limit.

## Round 44 changes

- **Selecting keyframes with Shift:** Shift-click (like Ctrl-click) adds a keyframe to the selection, or takes it out. To select a range, use Shift+Alt-click: every keyframe between the last one clicked and this one.
- **Delete in the frames bar:** click a frame in the frames bar and press Delete (or Backspace). That frame is deleted and the layer stays.
- **Fill brush tool** (Shift+G, grouped with the Brush): it paints solid shapes. The area you draw around fills with the color, with no outline, and becomes an editable filled path.
  - It has its own *Smoothing* and *Stabilize* (with *Rope*): `S.fbSmooth`, `S.fbStab`, `S.fbStabR`.
  - The Brush no longer has a *Fill* mode. Saved settings that used it switch to *Detailed*.
  - A tool bar you customized also gets the Fill brush, placed next to Fill.
- **Controller designer:** select a point and press Delete (or Backspace) to remove it.
- **Interactive controllers** (`o.ixGrab`): a controller can be turned into something the viewer drags.
  - Turn it on in any of these places:
    - right-click the controller › *Make it interactive*;
    - the *Interactive* checkbox in its Controller panel;
    - in Interactions mode, the *Controllers the viewer can drag* list.
  - **In Preview and in the exported web page,** the controller shows on the stage (its box, line or circle, its points and its knob). The viewer drags the knob, or presses on the box to make the knob jump there, and it drives its layers live.
  - **In Rive,** the controller becomes pointer cells over its box, which set number inputs (like mouse follow). Rive has no knob to drag, and the knob itself isn't drawn; the export lists this as a warning.
- **Blank keyframe works on every frame layer:**
  - Layers whose frames play by themselves (Loop, Play once, Ping-pong) first become held frames picked by keyframes, showing exactly the same (`SB.frames.toKeys`).
  - When it can't act, the button is greyed out and its tooltip says why: no layer selected, a layer without frames, a locked layer, or the animation is playing (`SB.frames.blankWhy`).
- **Paints: see-through colors, gradients and textures** (`js/render/paint.js`). A color value can be:
  - `#RRGGBB`;
  - `#RRGGBBAA` (see-through);
  - `grad:linear|radial:<angle>:<color>@<0…1>,…`;
  - `tex:<picture id>:<scale>` (a repeating pattern of a brush picture or your own picture).
  - **The color panel:**
    - *Color* gains *Opacity* and a *Transparent* button; swatches show a checkerboard behind see-through colors.
    - *Gradient* offers linear or radial, an angle, and color stops you can add, move and remove.
    - *Texture* lists the pictures, plus *Your picture…* and a size slider.
  - **Where paints work:** fills, outlines, lines, bucket fills, shape fill and stroke, and text color and outline. Other colors (glows, shadows) stay plain.
  - **How they behave:** a see-through color blends when animated; gradients and patterns switch half way. Exports that need one color (Lottie, FBX) use the gradient's first color or the picture's main color.
- **Side-bar choices as dropdowns:** in the side bar (and an interaction rule's sheet on phones), word choices like *Show / Hide / Switch* show as dropdowns (`SB.w.segToSelect`). Icon choices stay as buttons. Choices that have no current value show *Choose…*.
- **Trim (Ctrl-drag) knows loops and line ends:**
  - A line's crossings with itself count, so a loop drawn in one stroke keeps its loop and only the tails outside it go.
  - Line ends that stop on another line count too: a T-junction, or the end left by an earlier trim.
- **Tutorials** (File › *Tutorials…*, in `js/tours/`):
  - **The gallery:** cards with a live looping preview of what you make. Click a card for its description, length, difficulty and what you'll learn, then *Start*.
  - **The practice screen:** a tutorial makes its own screen, *Tutorial: …*, so your project stays as it is.
  - **The guide:** a character you can drag, with a speech bubble. It:
    - states the goal;
    - introduces each tool with its key, shown as key caps (some steps only count when you press the key);
    - gives a small task for each tool that builds the animation, ticked off when done with a word of praise;
    - offers a hint and a *Show me* button after a while;
    - ends with tips.
  - **The three tutorials:** *Frame by frame* (a bouncing ball), *Bones and rigs* (a waving arm) and *Controllers* (a knob that lifts and recolors a ball, then is made interactive).
  - **Your own character:** set `SB.tours.GUIDE.moods` (`talk`, `point`, `cheer`, `think`) to your picture files (for example `assets/guide/talk.png`). Until then a dashed "Your guide here" placeholder shows.
  - **Adding a tutorial:** write `js/tours/<name>.js` calling `SB.tours.add({ id, title, blurb, desc, minutes, level, learn, preview(ctx, t, w, h), setup(T), steps })`, and add its `<script>` after `js/tours/tours.js`. The step format is described at the top of `js/tours/tours.js`. `SB.tours.at.tool / title / sel` point the ring at buttons.

## Round 45 changes

- **Picking several frames** in the frames bar:
  - Ctrl-click adds a frame to the pick or takes it out. Shift-click picks every frame from the last one clicked.
  - Delete, copy, paste, duplicate (and the right-click menu) work on all picked frames. Dragging moves them together.
  - Frame keyframes keep showing the same drawings. A key whose frame was deleted shows the frame before.
- **Auto key on Hold puts the new frame in order:** drawing where there is no keyframe inserts the new frame right after the frame showing there, not at the end. Later frames move up one and their keys follow. Blank keyframe does the same.
- **Designed controllers in the side bar:**
  - The point map fits a small area whatever the controller's proportions, so a tall up–down controller no longer makes a huge empty panel.
  - Crowded points show as dots, with their names on hover. *Names: hide when crowded / always / never* switches this (`S.ctrlNames`).
- **Interactive controllers:** *Shows: its line or box / its knob* (`o.ixLine`, `o.ixKnob`) hide either part in Preview and the web page. A hidden knob can still be dragged.
- **Gradient tool** (Shift+F, after Fill brush; `js/tools/gradient.js`), like Illustrator's:
  - Drag across a shape or a drawn part to lay a gradient.
  - The gradient shows as a line: drag its ends to move, turn and stretch it (for radial: its middle and edge); drag the line to move it.
  - Slide the color dots along the line. Double-click the line for a new color; Delete removes the picked color.
  - The bar picks fill or outline, switches Linear / Radial, and has *Reverse*.
  - Gradients keep their place in the paint string (`grad:…:cx,cy,len`).
- **Checkbox rows in the side bar** start at the left and their text wraps (`.f.full`), instead of starting in the value column cut short.
- **Eyes follow a controller…:** on the stage, move the pointer away from an eye to set how far the eyes can look (a ring shows round each eye), then click. Esc cancels.
- **Tutorials, much more guided:**
  - **Spotlight:** while a step points at something, the rest of the app dims and can't be clicked; only the place to use stays open. Keys other than the ones the step teaches (and undo) do nothing, and the guide shakes if you try.
  - **A mouse picture** shows what to do: click, right-click, double-click, drag or scroll.
  - **Pink dashed guides** on the stage show where to draw, which dots to click and where to drag.
  - **Skip** does the step for you.
  - The text is short, with a progress bar.
  - Timeline steps are their own steps: the ruler at a time, a layer's row, a keyframe.
  - Menu steps point at the item to choose next.
  - The guide moves out of the way of what it points at, until you drag it yourself.
  - **Five tutorials:**
    - *Drawing tools* (a cat: Brush and brushes, colors, Fill bucket, Fill brush, Eraser);
    - *Frame by frame*;
    - *Keyframes and tweens* (K, the ruler, Auto key explained, easing, bending the motion path);
    - *Bones and rigs*;
    - *Controllers*, now eyes that look around: pick the pupils, Eyes follow, set the reach, drag and keyframe the knob.
- Tutorial format additions (see `js/tours/tours.js`): `allow`, `mouse`, `at`, `ghost`, `free`, `keys`, `enter`; helpers `SB.tours.at.row / keyAt / rulerAt / item`, and `T.near()` / `T.timeAt()` for checks.

## Round 46 changes

- **Tutorials have no voice** any more (it was removed).
- **Drawing steps wait for you:**
  - A step where you draw or drag on the stage goes on only after you have worked at it a few seconds and stopped (no stroke in progress, nothing changed for 1.5 s).
  - Even then it doesn't jump on: the guide praises it and shows *Next*, so you finish when you like.
  - Other steps go on a moment after they are done. `minTime` (ms) sets a step's own wait.
- **Tutorials never lock you out:**
  - If what a step points at isn't on screen (scrolled away, or a bar laid out without it), it is scrolled into view; if it still can't be seen, nothing is dimmed or blocked for that step.
  - A shortcut step also counts the button the ring shows, with a toast reminding you of the key.
- **Drawing tools tutorial:** new steps for Smoothing and Stabilize (in the Brush bar), the cat's mouth (a small "w" on a guide) and the Smooth tool. The Eraser step now cuts a notch in an ear tip instead of the head.
- **Eraser without spikes:**
  - The erased area is now made of round pieces along your stroke (always convex), so a scribble that turns back sharply no longer leaves thin spikes.
  - Any spike sharper than about 18° left right at the eraser's edge is taken off the shape (`despike` in `js/render/bool.js`).
- **Gradient tool:**
  - The bar above the stage shows the gradient's colors; click one for its color and opacity.
  - On the stage, double-click a color dot for the same panel (color and opacity only).
- **Tutorial maker** (Settings, the small *Tutorial maker…* link at the bottom; `js/tours/maker.js`). Make tutorials without code, kept with your own settings (`S.myTours`), with *Export* / *Import* to move them as a file.
  - **New**, or **copy a built-in:** the copy keeps the original's start and each step's check, and can show instead of the built-in.
  - **Per tutorial:** title, card text, description, what you'll learn, level, minutes, the closing line. *Start with* saves the screen you are on as the practice screen's starting point.
  - **Per step:**
    - what the guide says;
    - **Goes on when**, one of the magic rules: they press Next; a tool is picked; a shortcut is pressed; a layer is selected; they draw new parts; a layer changes; a layer has frames; a layer has keyframes; the playhead is at a time; it plays or stops; Auto key is on or off; a menu opens; they click what it points at; some seconds pass; a JavaScript check of your own (for a copied step, also "as in the original step");
    - the shortcut to teach;
    - **Point at**, with *Pick on screen*: click any button or panel, and a selector is made for it;
    - what can be clicked (the stage, or everything with no dimming);
    - the mouse picture and where it goes (click on the stage to place it);
    - guides on the stage (dot, circle, line, arrow: click to place them);
    - a minimum wait, a hint, and a tips card.
  - Steps move up and down, duplicate and delete. *Try it* and *Test from here* run the tutorial (`SB.tours.start(id, step)`).
  - Your tutorials appear in the gallery marked *Mine*.

## Round 47 changes
- **Tutorial maker only under Settings › Project.** The link is gone from the other tabs.
- **Tutorial studio, on the screen** (js/tours/studio.js, replaces the long list as the main editor):
  - A small panel docked at the bottom; drag it by its grip. The guide shows the step live, right where learners will see it; Back/Next walk the steps.
  - Steps are numbered chips with the guide's face: click to edit, drag to reorder (or the ‹ › buttons), Shift/Ctrl-click to pick several and **Combine** them into one, duplicate, delete, add.
  - Each step: the text, the guide's **face** (calm, talking, happy, cheering, wink, idea, thinking, looking, surprised, sad), when it goes on (the magic rules), what it points at (pick on screen), the mouse picture, the key it teaches, the **bubble side** (auto/above/below/left/right), a tip card. **Drag the guide** to place it for that step.
  - **Draw on the screen**: arrow, line, box, ring, free path, dot. Over the stage they follow the stage as it zooms; elsewhere they stay on the window. Pick a drawing to recolor it, make it solid, label it, delete it, or turn it (a free path too) into an arrow, a line, a box or a ring.
  - **Record**: do the thing in the app and each action becomes a step with its words, rule and pointer: the tool you pick (key or click), keys you press, Play/Stop, buttons you click, right-clicks, menu items ("Choose Ease › Bounce"), drawing on the stage (your stroke becomes a path), dragging (an arrow), selecting (a ring), clicking the ruler (a time rule). Then fix the words, combine and tidy.
  - More (⋯): title and card text, **character** (Pip, Mo, or your pictures), start screen, copy a built-in, **order of the tutorials** in the gallery, export/import, the old full list, delete.
- **New guide faces** (js/tours/faces.js): two drawn characters with ten moods; the face talks, breathes and hops, and its look follows the step (tips get the idea face, tasks the looking face) unless you pick one.
- **Tool bar (Storyboard Studio layout):** the bucket (Fill) and the Gradient are their own group now, apart from the brushes (Fill brush stays with Brush). A tool bar you had changed gets the same split once.

## Round 48 changes
- **Tutorial maker: move and size what you drew.** With the pick tool (the arrow, first in the Draw row), click a drawing, then:
  - drag it to move it;
  - drag a corner handle to size it (Shift keeps its shape; a circle stays round);
  - for an arrow or a line, drag either end.
- **Move the mouse picture.** Drag it where it should be. Over the stage it stays with the stage; elsewhere it stays in place on the window. "Mouse: back to its target" puts it back on what the step points at. A mouse picture with nothing to point at shows mid-screen in the maker, so you can drag it into place.
- **Right-click steps say exactly what to choose.** The step's "A menu opens (right-click), then…" option has a **Then they choose** field, for example `Ease › Bounce`. Type it, or press **Pick from the menu**: open the menu in the app and click the item.
  - The learner first sees the right-click on its target, then, once the menu opens, a click picture and a ring on the item (on Ease, then on Bounce once its submenu opens).
  - The step goes on only when they pick that item; a different item doesn't count.
  - Recording a right-click and then a menu choice makes one step: "Right-click here, then choose Flip › Flip horizontally."
- Fixes:
  - A menu item whose submenu is open now stays highlighted.
  - The tutorial check for "a menu is open" now really checks that one is showing.
  - The keyframes tutorial's "Do it for me" no longer breaks menus.

## Round 49 changes
- **Fix:** in the tutorial maker, the ⋯ (More) menu and its submenus opened *behind* the panel. Context menus now sit above the maker panel. The tutorial ring and mouse picture still show on top of a menu item, so right-click-then-choose steps look right.

## Round 50 changes
- **Points tool, reworked to behave like Figma and Illustrator:**
  - Clicking a point selects only that point, even before its part is selected. Unselected points are hollow, selected ones filled.
  - Handles show, and can be grabbed, only for the one selected point. A sharp point has none.
  - Points win over handles. A sharp corner's hidden, zero-length handles are never grabbed. This was why dragging a shape's corner bent the outline instead of moving the point.
  - Dragging several selected points moves them all. A click without dragging on one of them selects just that one.
  - **Double-click** one point to make it smooth (handles appear) or sharp again. With several points selected, double-click does nothing.
  - Shift-click or Ctrl-click adds or removes a point; Ctrl+Shift-click selects every point between.
  - Box-select picks the points of any path in the drawing.
- **Several parts selected (Points tool):** set the **Line** color, the **Fill** color and the **Width** of all of them at once. Width shows "mixed" when they differ.
- **Shapes:**
  - The line and speech bubble are gone from the shape lists. Older projects still draw them.
  - Triangle is now **Polygon**, with a number of corners (3–60), set with − / + or a slider in the inspector, or "Corners" on the bar.
  - The **Star** has a number of points too.
- **The tutorials folder** (`tutorials/`, see `tutorials/README.md`):
  - `config.js` holds the default guide, the guides, the tutorial files to load, and the gallery order.
  - `characters/<name>/<mood>.svg` holds animated SVG guides (Pip, Mo), ten moods each. They breathe, blink, talk, sparkle… Edit them in any vector app. `preview.html` shows them all.
  - `lessons/` holds the built-in tutorials, moved from `js/tours/`.
  - `my-tutorials/` takes your own: in the maker, **⋯ › Save as a file for the tutorials folder**, then list the file in `config.js`.
  - **Default guide:** set it in `config.js` (`character`), or in the maker: **⋯ › Default guide of every tutorial**. A tutorial can still pick its own.
- **Starting a tutorial with a ready screen:** in the maker, **⋯ › Start like this screen (layers and settings)**. This now also saves the tool, the playhead, Auto key, onion skin, the brush and the selection.

## Round 51 changes
- **Color picker:** the Transparent button is gone; the Opacity slider uses the whole row (0 is see-through).
- **Mask:**
  - "Use as mask for the layer below" always makes a new group of just the mask and the one layer under it, also inside another group (the new group sits where they were).
  - The Mask item keeps its place in the layer menu (right after Effects), masked or not.
- **Timeline:** with several layers selected, drag any of their names to move them up or down together. They keep their order, and can go into a group.
- **T** adds text.
- **Mode names:** Video, Interactive, Game Engine, Blender (FBX).
- **Export:**
  - "Export as" lists Video, Sprite sheet, Images, **SVG animation**, **Interactive** (Format: HTML, Rive or SVG), **Game Engine** (Format: Unity or Godot), Blender and Lottie.
  - **SVG animation:** every frame as shapes, shown in turn, with no script. Loop or play once. Frames that look the same are kept once.
  - **Interactive › SVG:** the same SVG, but it waits on its first frame and plays when you click it, or point at it; clicking again starts it over. SVG can't hold rules, screens or controllers: that is HTML.
  - **Sprite sheet › SVG:** the sheet as one vector SVG (with the JSON for Phaser and PixiJS).
  - The SVG comes from the same drawing code as everything else (js/io/svgctx.js): lines, fills, text and gradients are shapes. Effects SVG can't draw (erasing, blurs, shadows, textures) become pictures inside it, so it always looks like the app.
- **Tutorials** (see tutorials/README.md):
  - **Task** steps: the learner tries it alone, with the whole app free to use, plus a **Hint** button and **Done**.
  - A **picture** in the guide's bubble.
  - A **drag path**: click the points the drag goes through, and the mouse picture travels along them.
  - **Right-click steps** block other clicks and tools until the menu shows (a long press still works on touch).
  - A **cover** picture for the gallery card.
  - **Groups** in the gallery (Drawing, Animation, Rigs and controllers, My tutorials…), with chips to filter.
  - Dialogs, menus, color pickers and messages now show above the maker's panel.

## Round 52 changes
- **Tutorials:**
  - A task step's heading is just **Task**, with a notepad icon.
  - You can drag the guide by its speech bubble too, not only by the character; its buttons still click.
- **Points tool:** double-click empty space to go back to the Select tool.
- **Trimming lines** (Ctrl-drag with the Brush or Eraser): a line that stops where it crosses a thinner line no longer shows its round end on the other side. The new end steps back just enough, using both widths and the angle they cross at.
- **Mirror** (Brush, Fill brush and Eraser): turn on Mirror in the top bar and what you draw is drawn again, mirrored.
  - Drag the dashed line's middle dot to move it, and its end dot to turn it (Shift: 15° steps).
  - In the bar: Upright, Level or any angle, and a button to put the line back in the middle.
  - It is right on moved, scaled and turned layers too.
- **Fix:** erasing across a line drawn with pen pressure could stop with an error.

## Round 53 changes
- **Fill**: the gap closer no longer blocks narrow corners and wedge tips. Pixels in thin notches next to the filled area are taken in (js/render/raster.js `notches`). A click inside a tiny corner fills it without gap closing.
- **Order of drawing parts**: with parts selected in the Points tool, the bar and the right-click menu (Order ›) have Bring to front / Forward / Backward / Send to back.
- **Join points**: select two open path ends. The right-click menu offers "Join the two points" (merge at the middle) and "Connect them with a line"; the same buttons are in the bar. Two ends of the same path close it.
- **Mirror** now also works with Pull, Width and Smooth.
- **Pull falloff**: choose Smooth, Sphere, Root, Sharp, Linear or Constant from the bar. Each option shows its curve.
- **Dashed lines**: Dash length and Space (× line width) are set in the brush bar, the brush editor, and the bar for selected dashed lines (`bs.dl`, `bs.dg`).
- **My actions** (js/ui/macros.js): Settings › Shortcuts › Record a new action. It records shortcuts and layer right-click menu items. Then you name it, set a shortcut, and can play, edit or delete it.
- **Tutorial maker**: the step strip keeps its horizontal scroll. Previous/next buttons (Alt+←/→) and "Step i of n" are at the top, together with Duplicate and Delete. Move earlier/later stay at the bottom.
- **Controller fix**: on layers that already had keyframes, editing a pose saved the drag as a temporary preview (lost) or changed the layer's own keyframes. Now the layer's animation is set aside while you edit a pose and restored afterwards.
- **Side panel**: adding Effects, Controller, Rig, Physics or Mask from the right-click menu opens and scrolls to that section when the panel is open.

## Round 54 changes
- **Controller spots follow a moved layer** ("Adds: On top"). Each spot is now stored as a change from the center spot, so after you move a layer (an eye with its pupil), opening a spot shows it where the layer is now, and saving keeps it relative. Editing the center spot moves the layer itself (its keyframes shift). `showPose` / `savePose` in js/rig/controls.js.
- **Controller › Edit multi objects**: in the Controller section (or the button in the bar above the stage), click a point. Every layer the controller moves shows its pose there. Select and move, scale or turn any layers, several at once, then press Save in the floating bar. Layers you changed that it did not move yet get the controller added (`enterMulti`, `saveMulti`, `endMulti`).
- **Group box**: with two or more layers selected, one box goes around all of them (js/tools/groupbox.js). Corners scale them together (Alt: from the middle), sides stretch (Alt: from the middle), and the round handle turns them around the middle (Shift: 15° steps).
- **Fill between close lines**: "Close gaps" now reaches past the edge of thick lines; before, it sat inside lines wider than twice the gap (pen lines), so it did nothing. Thin slivers left at sharp tips are filled however long they are.
- **Line → fill keeps the brush**: thin ends, width changes, wobble, dashes (one shape per dash), rough doubled lines, opacity, and the pencil, chalk, marker or soft look (`ftx` on the fill) (`G.outlineLook`).
- **Button names**: when Settings › Button names is off, icon buttons in the bar above the stage show only their icon (the name is in the tooltip). Buttons that show a current choice (the line style, "Lasso ▾") keep their text.

## Round 55 changes
- **Several controllers move together**: with two or more selected, dragging one's box moves every selected box, and dragging a knob moves every selected knob. Clicking one of them keeps the selection.
- **Removed** Controller › Edit multi objects (the round 54 bar, button and floating Save bar). Editing spots one layer at a time, and the relative "On top" spots, stay.
- **Snap points to points**: with Snap on, a path point dragged with Edit points (alone or with others) lands on another path point or line end within about 9 screen pixels; a pink ring shows it. Hold Alt to drag without snapping (`snapPoint` in js/tools/pen.js).
- **Brush bar**: the Dash and Space sliders for the dashed brush are gone. They stay in the brush editor and for selected dashed lines.
- **Drawing on another screen**: the Brush, Fill brush or Pen pressed on another screen first makes that screen the one you work on, so the line goes into a new drawing layer there (`SB.board.drawOn`).
- **Pull falloff that shows**: on paths (pen lines, shapes made into paths) the part within reach gets points every quarter of the size before pulling, so Smooth, Sphere, Root, Sharp, Linear and Constant bend it as differently as they do freehand lines.
- **Tool descriptions behind "?"**: the long description at the end of a tool's bar is now a "?" that shows it on hover (and on click), for every tool. Status messages (recording) stay visible.

## Round 56 changes
- **Controller snap**: with Snap on, a controller's knob snaps only to its own points (center, left, right… or designed points) within about 12 screen pixels, never to other layers' edges (`ctrlSnap` in js/tools/select.js).
- **Controller › Add and edit layers** (the Controller section, or "Edit layers" in the bar above the stage). Pick a point; every layer the controller moves shows its pose there. Select any layers and move, scale or turn them (several at once).
  - A small window stays open while you do: the controller's name (click it to show the controller in the panel), its points as a map (the point being edited is big, recorded points are filled, click another point to save and go on there), the layers in the edit as chips (click one to select it, × to take it out; layers you changed are marked "new" and get the controller on Save), and Save / Cancel.
  - The Controller section lists the layers it moves the same way at any time (× stops the controller moving one).
  - Code: `enterMulti`, `saveMulti(next)`, `unlink` in js/rig/controls.js; `pointsMap`, `layerChips`, the 'ctledit' panel in js/rig/ui.js.
- **Looping frames**: in the frames bar, select frames (Shift-click), right-click › Loop these frames. The frames before them play once, then they repeat until the layer ends. On a Frame library drawing, a keyframe on a looping frame plays the loop from there. Marked `f.lp` on the frames (an orange line, ↻ on the first); right-click › Stop the loop.
- **Action strips** (js/rig/actseq.js): a rig with actions gets an "Action strips" section. Move the playhead, then Add at the playhead: from there the rig plays that action, looping, until the next strip. Each strip has a Blend time to go over smoothly from the one before. They show on the rig's clip in the timeline (click one to change its action or blend, or remove it). "Play" off mutes them, so you can edit an action. Video export shows them; Unity, Godot and Blender export each action on its own.
- **Tutorials, remade and extended** (tutorials/lessons, listed in tutorials/config.js). 15 short lessons in 6 groups, ordered by how much you need them:
  - **Start here**: Drawing (brush, size, eraser, smooth), Keyframes and tweens, Frame by frame (five frames, Detailed vs Simple curve, Fill brush, onion skin).
  - **Drawing**: Fills and shaping (fill bucket, fill brush, width, pull), Vectors (the Pen, points, handles).
  - **Animation**: Physics, Follow (a hand grabs a ball).
  - **Rigs and controllers**: Bones and rigs, Controllers (the eyes, moving the controller's box), Advanced rig (weights, bending).
  - **Effects and video**: Effects and transitions, Masking, Video basics.
  - **Interactive and export**: Interactive basics, Game engines (Unity and Godot: what you can make, pros and cons).
  - Each one uses simple shapes, ends with a small task you do alone, and goes back to the start before playing once there are two keyframes.

## Round 57 changes
- **New name: Toonzi 2D.** File tags (`storyboard-studio`, `storyboard-rig:`) are unchanged, so earlier projects, brushes and exports still open.
- **GitHub-ready**:
  - a new README.md (features, quick start, structure, how to add your animations);
  - this changelog (the old README);
  - LICENSE (MIT at first; AGPL-3.0 since round 59), .gitignore and .nojekyll;
  - docs/index.html, a documentation page for every tool;
  - docs/media/, with animations exported from the app.
- **Action strips in the timeline**:
  - right-click the rig's clip › Add action strip at Ns › an action (at the time you clicked);
  - drag a strip's name to move it, and its small round handle to change the blend;
  - click a strip to change its action, pick a blend (none, 0.25, 0.5 or 1s, or other) or remove it.
- **Loop keyframes** (right-click a layer › Loop keyframes): its keyframes play, then start again from the first one for as long as the timeline runs (`o.kloop`, `SB.tracks.loopT`). A "↻ loop" badge shows on its clip. The Looping frames option from round 56 is removed.
- **Show only this in the timeline** now locks every other layer: they can't be picked or dragged until you show all layers again (`tree.soloOut`).
- **Reset controller** in a controller's right-click menu: the knob goes back to its rest point.
- **Physics › Hits** (Ground / Ground + walls / Only surfaces) is out of "More", next to Weight and Bounce.
- Fixes:
  - an exported web page no longer copies an opened example's script or tries to load the tutorial lessons;
  - a stale "GIF" mention is removed.
- **Tutorials** (22 now):
  - **New group "Quick and powerful"**, near the top: Auto key hop, Logo reveal (transitions and effects), Slingshot (keys, then physics), Dynamic bones (a wobbly antenna), Living lines (animated brush), Wrecking ball (physics hanging from a rig, a solid wall), Action strips.
  - **Cleaned-up practice art**: exact pen paths for the house; the ball is on top of the hand in Follow; cleaner arm, cloud and weights previews. A shared helper (tutorials/lessons/art.js) draws these shapes.
  - **Frame by frame** moved to Animation.

## Round 58 changes
- **GIF export** (Export as › GIF; js/io/gif.js, no library). Each frame gets its own 256-color palette (median cut). Options: colors (256/128/64/32), Smooth gradients (dithering), Loop, and a transparent background (1-bit). Delays are in hundredths of a second, at most 50 fps.
- **Pull tool on paths**: no more steps or kinks. A point's handles now turn with the slope of the pull (the same turn for both handles, so smooth points stay smooth).
- **Sprite sheet editor** (Export › Sprite sheet › Arrange frames…; js/io/sheeteditor.js):
  - drag frames to reorder; pick with click, Shift or Ctrl; delete or bring back deleted frames; move picked frames to the start;
  - name frames (double-click) and name animations from the picked frames (they go in the JSON `animations`);
  - remove duplicate frames (they share one cell); set columns and padding.
  - The layout is saved with the project (`S.doc.sheets[screen]`), so the next export keeps every frame in the same cell; new frames go at the end; a different frame rate is mapped by time.
- **Game engine frames**: in the export dialog, "Morphs" and "Animated lines" are now number fields. Right-click a drawing › Game engine frames… sets this layer's own counts (`o.expMorph`, `o.expLine`), which override the export dialog's numbers.
- **Pen fill color**: the Pen's Fill now has its own color (it used the line color). In Edit points, a closed shape without a fill shows a Fill color button.
- **Tutorials gallery**: the selected tutorial's details stay in view while the cards scroll.
- **Settings**: Effects and Transitions are one tab, "Effects & transitions". The logo menu's "Save as an example file…" is removed.
- **Dialogs stack**: a dialog opened from another dialog (a prompt, the sheet editor) sits on top, and closing it brings the one below back.
- **Clean up weights…** (Rig section, or the weights tool bar; js/rig/weightfix.js).
  - **Analysis:** it samples every bound layer and finds points with no weight, weights that don't add up to 100%, broken values, spikes, stray patches, far-away bones, too many bones and tiny leftover shares.
  - **Fix:** it repairs these with goal fixes, pulling spikes toward their neighbours, smoothing rough spots, pruning tiny shares and capping the number of bones, and leaves firm cores alone.
  - **Pose check:** each change is tested against the rig's keyed poses and test turns. A change that moves a healthy point more than the allowance (Gentle/Normal/Strong) is softened or skipped.
  - **Dialog:** plain-language counts, Preview, Show original/cleaned, Apply (undoable), Cancel. Problem spots are ringed on the stage.
- **Toonzi the mascot**:
  - the new logo (assets/logo.svg: the top bar, the welcome screen, the browser tab, the README);
  - the default tutorial guide, with 10 moods told mostly with the eyes (tutorials/characters/toonzi).
- **The built-in example is now a 27-second trailer for Toonzi 2D**:
  - Draw it, Ease it, Style it, Rig it, Drop it;
  - then the logo reveal, built with animated brushes, eases, effects and transitions, masks, a bending rig with a controller and action strips, and physics.
- **Tutorials** (24):
  - **Show me instead of Skip:** guidance replays and a short extra hint appears; "Do it for me" only after about 25 seconds or two Show me presses.
  - **A learning path in 7 numbered groups:** every lesson uses only what came before. A new "Actions" lesson comes before "Action strips"; a new "Storyboard" lesson covers Hold frames with Auto key.
  - **Every lesson ends with a real Task step.**
  - **Click or shortcut:** tool and button steps accept either.
  - **Game engines** explains the new frame counts.

## Round 59 changes
- **License: GNU AGPL-3.0-or-later** (LICENSE; README › License explains it in plain words). Anyone may use, share and change Toonzi 2D. A changed version that is shared, or run on a website for others, must publish its source under the same license. The animations people make stay theirs.
- **Top bar**: just the mascot, with no box and no arrow, next to the project name (bolder). Light theme: assets/logo.svg. Dark theme: assets/logo-dark.png, the light-outline mascot.
- **Trailer (the built-in example)**, now 34 s:
  - opens on "Welcome to Toonzi" with the slogan "Everyone can animate";
  - a new "Play it." shot shows Unity and Godot export and an interactive web page with a button that reacts to a click;
  - the logo shot ends on "Everyone can animate", and the formats line includes GIF and Web.
- **Tutorials**:
  - the guide has a white outline, so it reads on dark screens;
  - the mouse wheel scrolls the dimmed panels during a step (e.g. down the right panel to a bone's segments);
  - "Effects and video" is now the second group.

## Round 60 changes
- **Tutorials gallery**: up to 1360 px wide on big screens, with up to 4 columns of cards next to a wider details column.

## Round 61 changes
- **First visit: tutorials right after the welcome.** Pressing Start in the welcome now opens the tutorials gallery ("Learn Toonzi in a few minutes"), so new users can try a lesson first. "Skip, I'll explore on my own" (or closing it) goes on to the usual start dialog. The logo menu › Tutorials… is unchanged.

## Round 62 changes
- **README: a fun, simple first view.** The top of README.md now has the mascot (the light or dark logo, matching GitHub's theme), the slogan "Everyone can animate", two big buttons (Open Toonzi 2D: https://idont12.github.io/toonzi-2d/, Read the docs: https://idont12.github.io/toonzi-2d/docs; drawn as docs/media/btn-open.svg and btn-docs.svg), the hero animation, four friendly feature tiles and "Start in 3 steps". All the technical parts are kept below, under "For developers". Out-of-date lines fixed (24 tutorials with Toonzi as the guide, GIF export, the Pages links).
- The first-visit tutorials text now names the logo menu (click the logo › Tutorials…) instead of a File menu.

## Round 63 changes
- **New logo** (assets/toonzi-logo.svg, from the artwork you sent, with a stray frame line removed): at the top of the README and at the top left of the docs. It has its own white outline, so it reads on GitHub's light and dark themes.
- **Interactive playground** (logo menu › Examples › Interactive playground; js/playground.js, built from the app's own parts like the trailer): Toonzi's eyes follow the mouse (a controller and a Pointer moves rule); Hop, Dance and Flip buttons blend between four rig actions and go back to Idle when they end; Dance turns on and off with a variable and two Every frame rules; buttons and switches grow under the mouse (Hover / Leave); three switches show and hide party colors, orbiting stars and a wavy rainbow title; a Size slider is an interactive controller the viewer drags; hovering Toonzi pops a "Hi!" bubble and a click plays a Jelly effect. 26 rules in all.
- **README banner**: a recording of the playground (docs/media/playground.gif) that links to the live page, docs/media/playground.html (the playground exported as Interactive › HTML). A README can't run a page, so the picture is the way in. The docs page shows the live playground in its demos.
- **Documentation in the menus**: every right-click (and long-press) menu ends with Documentation, which opens docs/index.html at the part about what you clicked (timeline, frames, layers, rigs, controllers, masks, physics, interactions, tools). The logo menu has it under Tutorials. New js/ui/docslink.js and a book icon.
- **Phones**:
  - the welcome and the first-visit tutorials fit a tall narrow screen: smaller cards, two per row, and the buttons stay at the bottom while it scrolls;
  - in the tutorials, the picked one shows in a bar at the bottom with its Start button, the groups scroll sideways, and "Skip, I'll explore on my own" is at the top;
  - the dock's two tabs are now one dropdown: Timeline and frames, Timeline, Drawing frames, or Settings of the selected layer, with a button beside it to jump to the settings and back;
  - the settings get room: the dock grows to about half the screen while they show (and goes back after);
  - swiping up and down over the settings scrolls them, even when the finger starts on a field's name (those still change the value when dragged sideways);
  - the dock's handle is bigger, so it is easy to pull up or down.
- **Fix**: a "Show / hide a layer: toggle" rule could show a layer that starts hidden but never hide it again. The "Layer is shown" condition now also counts a layer a rule has shown.
- **Fix**: the wide tutorials gallery from round 60 broke the layout on phones (the side pane sat on top of the cards).
- Docs brought up to date: 24 tutorials in their 7 groups, Toonzi as the guide, GIF export, the logo menu list.

## Round 64 changes
- **Docs link**: the README's Documentation button and links now go to https://idont12.github.io/toonzi-2d/docs/ (with the slash). On a web server the app's Documentation item opens docs/ too.
- **Resizing**: dragging a corner now changes the width and height freely, for one layer and for the box around several layers. Hold Shift on any handle (corners and sides) to keep the ratio. The Select bar hint and the docs say so.
- **Pixel art** (js/tools/pixelart.js):
  - each screen can be pixel art: the Project / This screen panel › Pixel art › "This screen is pixel art", with a size from 32 to 640 pixels across;
  - the screen is then drawn that small and shown big with no smoothing, so shapes, text, drawings, images and particles all turn into pixels on one grid, on the stage and in every export;
  - Sharp edges (on by default) makes every pixel fully on or off; the background is drawn on its own, so edges never blend into it;
  - a new **Pixel brush** tool (Shift+B, in the tool bar after the Fill brush) paints squares on that grid, on a new Pixel art layer (type 'pixels', one map of squares per frame: frame by frame, onion skin and Auto key work);
  - its Size is in pixels, with Draw, Erase and Fill modes (Fill: the joined squares of one color, or an empty area, up to the edges of the screen); Alt-click picks a color; the Eraser tool erases squares too; the grid shows while the brush is picked and you are zoomed in enough;
  - Lottie keeps pixel art layers as sharp pictures.
- **Particles** (js/model/types/particles.js):
  - a new layer type, added from the tool bar's Particles button or right-click the stage › Add particles, with 8 looks to start from (Fire, Smoke, Snow, Rain, Confetti, Sparkles, Bubbles, Magic trail);
  - settings: a stream (per second, optionally already flowing at the start) or bursts (how many, again every N seconds), life and how much it varies, where they are born (a circle this wide), speed and how much it varies, direction, spread, gravity (less than 0: floats up), air drag, spin, shape (dots, soft dots, squares, stars, sparks, rings), a random size between a min and a max, size at the end of life, two colors (fade from one to the other over life, or a random mix), fade out, glow, random seed;
  - on the stage, the selected particles layer shows an arrow: drag its tip to aim them and set the speed (Shift: 15° steps); dashed lines show the spread;
  - nothing is stored per particle (each one is worked out from its birth time and its own random numbers), so the timeline scrubs, plays backwards and exports exactly, and they move with the layer;
  - speed, direction, spread, gravity, sizes and colors can have keyframes (each particle keeps the values it was born with);
  - **Godot** gets a CPUParticles2D with the same settings (Godot's 2D units are the stage's, so speeds, gravity and sizes carry over), a white particle picture it tints, a color ramp, a size curve and an additive material for glow;
  - **Unity** gets a GameObject with ToonziParticles.cs, which makes and sets up a Particle System from the same settings (px → units, the fan of directions on a Circle shape, gravity, drag, size and color over life, spin, sorting order, additive for glow) and updates when you change them in the Inspector. The script compiles against a stand-in for Unity's API, so I couldn't test it in Unity itself;
  - in both engines the emitter's own motion and visibility are animated like any layer. Bursts in Godot repeat every Life seconds (a warning says so when that differs). Keyframed settings export with their value at the start (with a warning);
  - Lottie and Rive have no particles, and say so in their warnings.
- Docs: new Particles and Pixel art sections (and the Documentation item opens them for those layers and the Pixel brush). The README lists both.

## Round 65 changes
- **Fill on pixel art**: on a pixel art screen the Fill tool (G), and the Pixel brush's Fill mode, fill the joined pixels of one color as the screen shows them (all its layers), so lines drawn with the Brush, the Pen or shapes hold the color in. The color goes on the screen's Pixel art layer (made if there is none). On a Pixel art layer of an ordinary screen, Fill fills that layer's own squares. The Pixel brush now keeps painting on the screen's Pixel art layer instead of making a new one each time.
- **Particles with your own pictures**: Shape › "Pictures from a layer (your own)", then pick a layer (a drawing, pixel art, an image, a shape…). Every frame of it is one picture; each particle picks one at random, or (In order) plays them over its life. The layer is hidden for you. Fade, size and spin still work; colors don't tint pictures. Exports: Godot gets a picture strip with CanvasItemMaterial particle animation (a random frame, or the frames over each one's life); Unity gets the strip as a texture and ToonziParticles.cs sets up the Texture Sheet Animation (the script compiles against a stand-in for Unity's API; not tried in Unity itself).
- **Update a game project in one click** (js/io/gamelink.js): Export › Game Engine › Save: "Into my project" (Chrome or Edge on a computer). Pick the Unity project folder (with Assets) or the Godot project folder (with project.godot) once; it is remembered per project. Each export writes the same files with the same names and ids (Unity's .meta GUIDs were already made from the names), so the engine reimports them and scenes keep their links, the way Spine and Aseprite exports are updated. Unchanged files aren't touched; files the export no longer makes are removed, only inside its own folder (a hidden .toonzi-export.json lists what it wrote). Tested by writing into a stand-in folder twice and after deleting a layer. Docs: "Update your game project in one click".

## Round 66 changes
- **Onion skin on pixel art**: the frames before and after now show on Pixel art layers (js/ui/overlays.js draws their squares in the onion tint).
- **Gradient tool on pixel art**: on a pixel art screen (or a Pixel art layer) the Gradient tool paints squares: the brush color to a second color, in a number of Steps, with optional Dither (a 4×4 Bayer checker between bands) and Radial (js/tools/pixelart.js).
- **Any frame rate**: Screen settings › Frame rate keeps the 12 / 24 / 25 / 30 / 60 buttons and adds a number box (1 to 240). The export's Frame rate list includes the screen's own rate.
- **Shift keeps the ratio you started with**: scaling with the box (one layer or a group box), Shift now locks the proportions the layer had when the drag began (a stretched layer stays as stretched), from corners and sides; pressing or releasing Shift mid-drag switches cleanly.
- **Custom pixel ratio**: Pixel art panel › Pixels across (any number, 8 to 1024) and Each pixel (screen px per pixel), next to the preset sizes.
- **Pixel art screens frame by frame in Unity and Godot** (js/io/engines.js): an option (on by default when a chosen screen is pixel art) that exports each frame of the screen as one sharp picture: Godot sprites use the nearest filter, Unity sprites the Point filter with no compression, in Assets/<name>/Pixel Sprites (outside the smoothing atlas). Pictures that repeat are stored once.
- **Effects the format can't do, frame by frame** (Unity, Godot, Blender): an option, on by default, that draws a layer (or a group) with outline, glow, shadow, blur and other looks as one picture a frame, so it looks the same. Only the area around the layer is drawn (fast), and repeated frames are stored once. The dialog and the result list these layers in a **yellow note**, because it works but isn't the best way for those programs (bigger files, can't be changed there). Screens that use such effects are no longer blocked from these exports while the option is on.
- **Make animations with AI**:
  - **AGENTS.md** (and CLAUDE.md, llms.txt): a guide for AI assistants: run or copy the app, the project format (layers, keyframes, eases, drawings, pixel art, particles, groups, rigs and bones, controllers, effects), how to check, preview and hand the animation back, and rules for choosing tools (when to use groups, rigs, controllers, particles, pixel art, and when to split into frames) and for good motion.
  - **The editor opens a project from a link**: `#project=<packed JSON>` (the animation is inside the link), `?open=<url of a .json>`, or a page that sets `window.TOONZI_OPEN`. The same link again keeps your edits; a new one keeps the project you had in Recent projects; the start dialogs are skipped.
  - **Forgiving projects** (SB.project.prepare): a hand-written project can leave out ids, defaults, lengths, eases, effect settings and how layers attach to bones (`bind` without the math is attached on open), controller rest spots and drive slots.
  - **Logo › Copy a link to this animation**: a link to give back to an AI (or anyone) to keep working on it.
  - **tools/toonzi.mjs** (Node 18+, no packages): `check`, `link`, `editor` (one self-contained editor page with the animation), `preview` (pictures at a few moments, with Playwright), `unlink` (a link back to JSON), `serve`.
  - **ai/examples/**: bouncing ball, a robot with a rig, a controller, blink frames and particles, and a pixel art walk.
- Docs: Make animations with AI (new section 20), frame by frame in game engines, pixel art gradient, custom pixel size, any frame rate. README: "Or ask an AI to make it".

## Round 67 changes
- **Pixel gradient you can edit** (js/tools/pixelart.js): on pixel art the Gradient tool now keeps the gradient (on the frame, `fr.pg`) and shows its line like the vector Gradient tool: drag its ends or the line, slide the color dots, double-click the line for another color, change colors in the bar, Reverse, remove a color. Click a gradient made earlier to edit it again; Done lets go. Squares painted over since keep their paint.
- **Kinds of pixel gradient**: Normal (plain bands), Dithering (4 × 4 Bayer checker between bands) and Halftone (dots that grow from one color into the next, from a round clustered-dot pattern; Dot size 2 to 16), with Linear / Radial and Steps (2 to 64).
- **To vector**: the pixel gradient becomes vector art you can edit: one path with a real vector gradient (edited with the Gradient tool), or one path per color (the same pixels as shapes). The squares move to a new drawing layer just above.
- **Frame rate in the panel**: This screen (or Project) in the right panel has a Frame rate box (any number, 1 to 240).
- **Particles: global position** (Motion › When it moves): *Carry them* (local, as before) or *Leave a trail* (global): each particle flies on from where the layer was at its birth, so a moving emitter leaves a trail. Unity (World simulation space) and Godot (`local_coords = false`) get the same setting.
- **Effects in Game Engine and Blender screens**: every effect can be used now. Those the engine can't make are marked yellow, "not recommended": in the effects menus, on the effect in the panel (yellow border) and on the layer's timeline row (no longer red, and not removed when switching what the screen is made for).
- **One visual effects warning when exporting** (Unity, Godot, Blender): "You are using visual effects…: heavier, can have small bugs, check it", with **Show where**: every layer with such effects, marked (not recommended), and how it goes (onto its sprite, frame by frame, or left out). The same warning shows after exporting.
- **Still effects onto the sprite** (Unity, Godot; js/io/engines.js `rasterStill`): an outline, shadow, glow, blur, color change or inner shadow that doesn't change (not keyed) is drawn into the layer's own picture once, so the layer stays one sprite with its bones (follow and bend), controllers and keyframes. A check in the dialog (on by default); off, those layers go frame by frame as before.
- **Fix: weights after a goal curve**: brush (Add and Remove), Gradient, Lasso and Undo paint made after a goal-curve or Even out fix now go on top of it (each fix and edit has a time and they apply in order), so you can remove weight there. Older projects work as before until you paint again. **Clear fixes** shows in the bar whenever the rig has fixes, in every weight mode.

## Round 68 changes
- **Pixel art layer to vector** (js/tools/pixelart.js `SB.pixel.toVector`): right-click a Pixel art layer › Convert to vector drawing (or To vector in the Pixel brush bar). Every frame becomes filled paths, one per color (outlines traced from the squares, holes included), exactly where the squares were; the layer keeps its id, place, keys, timing, playback and effects, so rigs, controllers and constraints still find it. Undo brings the pixels back.
- **The editor in a chat window, no long links** (new js/io/bridge.js):
  - **Messages**: in an iframe (or a window another page opened) the editor says `ready`, opens what the page sends (`open`), answers `get` and `link`, moves the playhead (`time`, `play`, `pause`), and sends `changed` with the whole project a moment after each change (`watch` turns that off). Only its parent or opener is heard. `?embed` (or being in a frame) skips the start dialogs; what the editor adds by itself right after opening isn't reported as a change.
  - **Claude artifacts**: published with the `db` capability, the editor saves the animation to the artifact database (`toonzi/state`: `json`, or packed `z`, or `parts` for big projects) after each change, and opens what an AI writes there (`by: 'ai'`, a new `rev`) while the page is open. Other tabs of the same page follow along.
  - **tools/toonzi.mjs host**: a page with the editor in a frame (the public site, `--base`, or `--inline` with the whole editor inside): sends the animation in, keeps the person's latest version in their browser, Copy for AI, Save .json, Start over. `unlink` also reads a packed `z` or a file holding one.
  - AGENTS.md: "Inside a chat window (no long links)"; docs: "Right in the chat".
- **Hide or delete effects from the game export**: in the export dialog's visual effects warning (Unity, Godot, Blender), Show where now lists each effect with **Hide** (left out of this export only, the layer keeps it; **Show** puts it back) and a trash button (delete it from the layer, with undo). The list stays open while you work through it.

## Round 145 changes

- **Weight paint on mobile** (note 2): the touch studio's rig bar now has a **Weights** step beside Pose and Bones, so you can weight-paint which parts of a bending layer follow each bone without leaving the phone.
- **Copy weights to the mirror bone** (note 3): with a bone that has a mirror (`Arm_L` ↔ `Arm_R`), the Weights bar shows a **Mirror weights** button, and the rig ⋯ menu lists it too, that copies the bone's painted weights to its mirror bone, flipped across the line between the two bones (`R.mirrorWeights`). Weight-painting one side of a person is now enough.
- **Toggle a bone's mirror on mobile** (note 7): the rig ⋯ menu now offers *Mirror ⟨bone⟩ to the other side* / *Unlink the mirror of ⟨bone⟩* for the selected bone, so the mirror pairing can be set and cleared in the touch studio.
- **Quick timeline in the clean screen** (note 5): in the hide-the-tools (clean) screen, a small arrow at the bottom opens a one-layer timeline bar — the current-layer chip (tap to switch layers, + for a new one), back/play/forward a frame, add keyframe, auto-key, and a ⋯ menu (loop, onion skin, jump between keys, show all tools) — so you can animate without bringing the whole UI back.
- **Save a library master as a group** (note 9): saving layers to the Library now asks whether to save them *as separate layers* or *as one group element*; the group option wraps them in a group first, so the master places as a single tidy group.

## Round 144 changes

- **Bone hover highlight** (notes 1, 11): hovering a bone's name in the panel — the Bone tree, the "Bent by" list, or the new bone pickers — lights that bone up on the stage with a bright, thick, glowing gold outline (`S.hoverBone`, drawn in `drawRig`). The "Bone" bind and constraint dropdowns are now hover-aware pickers (`boneSelectBtn`) instead of plain menus, so each option highlights its bone as you point at it.
- **Mobile timeline auto-zoom** (note 6): in the touch studio the Timeline view zooms to fit the whole animation across the width (`SB.timeline.autoZoom`), and re-fits when the screen size changes; once you pinch or drag the zoom it leaves it alone (`S.tlManualZoom`).
- **One-layer timeline refinement** (note 10): tapping a layer's name opens the layer dropdown only when *One timeline at a time* is active; when several layers are shown, tapping a row just selects it as usual.
- **Removed "Blank keyframe"** (note 8): the Blank keyframe button is gone from the timeline bar (every layout) and the touch bar. The keyboard shortcut (F7 in the Adobe Animate keymap) and the underlying action remain.

## Round 143 changes

- **Touch studio — layer dropdown layout fixed**: the layer picker (tap a layer's name in the Timeline view) was laid out as a 2-column grid (it inherited `.pop-list`), so the title, the rows and the button scattered. It is now a clean vertical list: the title, the layers one under another (scrollable), and **New layer** at the bottom (`.pop-list.tui-lpop` is a flex column).
- **New layer menu opens in place**: choosing *New layer* now opens its list (Drawing, Text, Shape…, Picture/video/sound, Perspective grid, and Pixel art on a pixel screen) anchored where the layer list was, not at the top of the screen, as a matching vertical list (`.tui-newpop`).

## Round 142 changes

- **Toolbar**: the Pixel art layer, and the new **Perspective grid**, sit under the Drawing layer button (right-click or hold it to pick them). A Perspective grid button was added to the tool bar (its icon picks 1-, 2- or 3-point). Existing customized bars are migrated (`r142`).
- **Perspective grid on pixel art screens**: it draws crisp (not turned into the screen's pixels), as a guide should (`SB.pixel`'s render treats `persp` layers as smooth).
- **Perspective points snap with Shift**: hold Shift while dragging a vanishing point or the horizon to move it only across or only up–down.
- **Right panel**: "Position and look" is split into two sections, **Position** and **Look**. The *Smooth, not pixelated* and *Reference only* toggles moved from the "Pixel art" section into **Look** (Reference only now shows on any screen, so a guide layer can be kept out of exports anywhere).
- **Animated effects — Playing / paused** (keyable): each loop effect (shake, wave, spin, float…) has a **Playing** toggle with a keyframe button. Pause freezes the animation where it is; key it off and on to stop and start it over time (`fx:<id>:play`; the phase holds while paused and resumes where it stopped).
- **Touch studio (phones and tablets)**:
  - The *Add layer* button is gone from the Timeline view's bar.
  - The *layer you work on* dropdown is gone from the Timeline view's bar; tap a **layer's name** in the timeline rows to pick another layer or add one (it stays in the Frames view).
  - **One timeline at a time** (Settings › Appearance; On / Off / Automatic — Automatic is on for narrow screens): the Timeline view shows only the layer you work on. (Off during a guided tutorial.)
  - The bottom bar's **Menu** is now **Right click** with a mouse icon.
  - A new drawing layer starts on **Hold** (the frame library) like everywhere else, not *Play once*.

## Round 141 changes

- **Perspective grid** (new layer type `persp`, js/model/types/persp.js): 1, 2 or 3 vanishing points, a horizon, *Lines from the points* or *A tiled floor*, line count, area, color and width; round handles on the stage drag the vanishing points, a square the horizon. Everything can be keyed (the camera moves). *Brush snaps to it* (`S.perspSnap`): a brush stroke that starts heading toward a vanishing point (or across / up where the grid has those) runs straight along it (`SB.persp.snap`, in the brush's straight-line path). *Make it a drawing* turns its lines into a drawing; *Morph between these* works with grids (each line kept, so two grids with as many lines morph line by line). Added from the stage menu (*Add a perspective grid* › 1-, 2-, 3-point) and the touch studio's new-layer menu; it is picked by its horizon or vanishing points only, so what's under it stays easy to click.

## Round 140 changes

- **Library of masters (symbols)**: Saved objects are now the *Library*: a saved object is a **master**, every placed copy an **instance** (logo menu › *Library (masters)…*, right-click › *Library*). An instance's drawings come from its master: drawing, erasing, filling, pixel, pen, gradient and point tools refuse to work on an instance (a message points at the master), new drawing targets skip instances, and **double-clicking an instance opens its master** for editing. *Save and update everywhere* updates every instance in every screen (screens made from templates and shots too); instances always take the master's drawings, shapes, text and bones (`opt.always` in `SB.templates.syncInto`), and keep their own animation. The *Update the saved object from this copy* button and menu item are gone. An instance's drawings are the same in every action (not per action).
- **Fix: copies following their original after drawing** (templates and the Library): the renderer leaves small cache fields on strokes (`_flatK`), which made a drawn copy look changed by hand, so it stopped following. Comparisons now ignore fields that start with `_`.

## Round 139 changes

- **Each action has its own drawings** (Drawing and Pixel art layers): switching actions stores the layer's frames (and how they play: Frame library / Loop…, fps) in the action you leave and loads the ones of the action you go to (`act.frames`, `act.fplay`, by layer key). A drawing added, changed or deleted in one action no longer shows in the others, and the others' Frame keys keep pointing at their own drawings (no more shifted frame numbers). A new action starts with a copy of the drawings; a drawing layer made in one action is blank in the actions that existed before it; an older project's actions get their own copy the first time you switch. Exports (`SB.actions.during`: Unity, Godot, Blender, sprite sheets, videos per action) and the interactive player show each action's own drawings.

## Round 138 changes

- **Touch studio (phones and tablets)**:
  - **Layer picker** like FlipaClip's, in the bar above the frames: the active layer (its icon and name); tap it for every layer (front first, groups open), tap one to work on it, its eye shows or hides it; **+** makes a new layer (Drawing, Pixel art on a pixel art screen, Text, Shape…, a picture, video or sound).
  - **No + Frame button**: frames are added with the + after the frames (it is also gone from saved bars).
  - **How the frames play** (Frame library, Loop, Play once, Ping-pong) is in the bar by default, so it can be changed from the Timeline view too (it was only in the Frames view's frame tools).
  - **Selection box on touch**: in the Timeline view, touch and hold empty space (¼ s, a small buzz where phones have it), then drag: every keyframe inside is picked (a quick drag still scrolls). Works in the value rows too.
  - **Keyframe menu on a long press**: a finger within 24 px of a keyframe (on the layer's row or in a value row) gets the keyframe's menu, not the layer's.
- **Big stage removed** (with its F key, its stage menu button, its small timeline, its Edit / Preview box and their styles). F now hides the tools in the touch studio (as the four-finger tap does).
- **Tablet layout removed**: the layouts are Desktop and Phone (Automatic picks phone for narrow windows); tablets and phones get the touch studio. A saved *Tablet* layout counts as Automatic.

## Round 137 changes

- **Duplicate effect overhaul** (was *Duplicate (grid)*): a *Pattern* choice — Grid (as before), Circle (copies, radius, start angle, arc), Spiral (radius to end radius over a number of turns), Along a path layer (copies spread evenly by length along the first line of a drawing or shape, which can be hidden; turn with it if you like) and Line to the end layer. *Last size %*, *Last turn °* and *Last opacity %* ramp the copies from the first to the last. An *End layer* makes the copies blend into that layer: its place (line), size, turn, opacity, colors (same kind of layer) and effects (numbers and colors of the same effects blend; effects only it has grow in) — copies with their own effects are drawn one by one through the normal layer drawing (`copySpecs`, `mixFx` in js/render/scene.js). Effect settings can now show only for some choices (`show(e)` on a param; the panel redraws when a choice changes). Older files keep their grid.

## Round 136 changes

- **Morph on pixel art**: a Pixel art layer's Frame keyframe has *Morph to the next keyframe* (and *Morph between these* works on two or more selected Pixel art layers, making a new one on the first one's grid). Each color's squares become a distance field per frame; the in-between blends the two fields, moved and stretched with the color's middle and size, and a square takes the color it is deepest inside (`SB.pixel.morph(o, a, b, u)`, cached). Colors found in only one frame pair with the nearest such color of the other and swap through an ordered (Bayer) dither; unpaired colors grow or shrink in place. Played by the scene for `pixels` layers, so it shows on the stage and in every export.
- **Gradients morph and animate**: `SB.paint.mix` blends two gradients of the same kind (colors at every stop of either, angle the short way round, middle and length), and a plain color into a gradient; a linear into a radial one, and patterns, still switch half way. Morphing frames blend their lines' and fills' gradients, and a fill keyed from one gradient to another now animates smoothly.

## Round 135 changes

- **Every selected clip looks selected**: with several layers or shots selected, all their clips (and row names) get the full selection highlight, not only the last one picked (`.clip.msel`, `.tl-row.msel`).
- **Zoom the timeline much further in**: the closest zoom now shows about 30 frames across the timeline (`SB.timeline.maxZoom()`: the timeline's width × fps / 30, at least 320 px a second), for the slider, Ctrl + wheel and pinch; the seconds ruler gets 0.5 s and 0.25 s marks when zoomed in.
- **Wave effect direction**: a *Direction (°)* setting (`angle`): 0 sways the layer sideways as before, 90 up and down, any angle between (the picture is turned, waved and turned back).

## Round 134 changes

- **Alt-scale keeps the pivot from before the scale**: pressing Alt in the middle of a scale drag now scales around the layer's center as it was when the drag began (its position, and a text box's size, are put back first), not around wherever the drag had moved it to.
- **Playback quality** (Settings › Appearance › Playback, `S.playQ`, kept with the preferences): *Real time* (default) keeps the speed; when drawing the stage takes longer than a frame, the stage canvas is drawn at a lower resolution while playing (`S.playRes`, down to 35 %, back up when it keeps up and at once on stop), and the video snapshot copy is made at most every 0.4 s while playing. *Every frame*: the clock never skips a frame and waits while a visible video is seeking (`SB.media.waiting()`); videos don't play by themselves but are set to each frame.
- **Pixel art in the Project settings popup**: the same rows as the panel's Pixel art section (`SB.pixel.rows(after)`), above Timing.
- **Big files**: new pictures over 4096 px on their longest side are made 4096 on import (`SB.media.MAX_IMG`, saved pictures are left as they are); a video or sound over 150 MB or 15 minutes isn't read whole for its waveform (`SB.media.light`; its sound is read when an export, lip sync or Move with sound needs it); undo history is capped by size (120 M characters, at least 8 steps) as well as 100 steps; reading a video without sound no longer throws an uncaught "Unable to decode audio data".

## Round 133 changes

- **The top bar follows the tool after resizing a screen**: dragging a screen's edge on the board picks that screen, and its bar (size, background…) stayed on for every tool afterwards. Choosing a tool now lets go of the picked screen (`SB.tools.set` clears `S.screenSel`, except for the Screens tool).

## Round 132 changes

- **Video plays and scrubs without the "Loading video" box**: a video layer keeps showing its last frame while it seeks or starts playing (`SB.media.frameOf`), and scrubbing asks for one seek at a time (the newest waits), so it keeps up.
- **Screens made from a template follow it at once**: every change to the original (new or deleted layers, text, colors, sizes, drawings, keyframes a copy hasn't animated) reaches its copies in the same undo step, no Update button. A value a copy changed itself stays its own (`tplB`: per value, what the original had at the last update). Right-click a copy's layer › Follow the template again drops its own changes. Copies made before keep every value that differs from the original.
- **Smooth layers on a pixel art screen**: any layer's panel has a Pixel art section on a pixel art screen: *Smooth, not pixelated* (`pxSmooth`: drawn at full sharpness, in its place among the layers: the screen is drawn in runs, pixel art and smooth) and *Reference only* (`refOnly`: left out of every export).
- **Pixel brush in screen pixels**: 1 px is one pixel of the screen's pixel art grid (a 16 × 16 screen: a 16th of its width); with pixel art off, one real pixel of the screen (it used the pixel art grid even when off). An empty Pixel art layer takes the screen's squares when you paint on it. The grid is never finer than the screen (`PX.size`, `PX.cell`).
- **Tiny screens**: a screen can be any whole size from 1 × 1 (it was 64 × 64 and even numbers; video exports round up to even sizes). Pixels across goes from 1, and the size list starts at 8.

## Round 131 changes

- **Export remembers each project's last export**: the format and every setting you exported with last (and the screens, when they still exist) are saved with the project (`doc.exp`), so Export opens the same way next time, also after closing and reopening the project or file. Undo doesn't change it. A project never exported starts from this session's last export, as before.

## Round 130 changes

- **Outline width in pixels for shapes on a pixel art screen**: with Outline picked, the Shape tool's bar has *Width … px* (1 to 32, `S.pxOutline`); it is used for Shape layers and for shapes painted as Pixels (`PX.shapeCells` `outline: n` peels n rings). A selected square-by-square shape shows its outline *Width* in pixels in its panel (0 = none) instead of screen units.

## Round 129 changes

- **Shapes on a pixel art screen stay editable**: the Shape tool now makes a Shape layer drawn square by square (`pxArt`, js/tools/pixelart.js `PX.drawShape`): select it to change its fill and outline colors, turn the fill off for an outline only, change the outline width (in pixels, along the inside of the edge), its size, turn or kind. It is drawn on the screen's own pixels wherever it is, so it stays crisp (only its own colors, no blended edges). The bar's new **Shape layer | Pixels** choice keeps the old way (squares painted on the Pixel art layer, to fill and paint over). The shape panel has *Square by square (crisp pixels)* to make one smooth again. The pixel art tutorial picks Pixels, since it fills the house.

## Round 128 changes

- **Color panel**: no Recent row any more (Global colors, Palette, In this project). A pencil next to Global colors opens the Global colors section of the side panel (it clears the selection, since that section lives in the project panel) to rename, change or remove them (`SB.gcolors.open()`).

## Round 127 changes

- **Global colors** (new js/ui/globalcolors.js; saved in the project as `doc.colors`): a named palette for the whole project. The side panel with nothing selected has a Global colors section: add one (from the colors the project uses, most used first, or a new one), rename it, see how many places use it, change it, or let it go. Every color panel shows the global colors first, with a + that makes the color you have global. Changing a global color changes every value in the project that holds that exact color, on every screen: layer colors, outlines, drawing lines and fills, pixel art (see-through kept), gradients, effects, keyframes, screen backgrounds, designed transitions. While you drag, the places found when you started are the ones that change, so passing through another color never picks it up. One undo puts it all back.
- Menus can show a color chip on an item (`dot`).

## Round 126 changes

- **Change several layers at once in the side panel**: with several layers selected, every setting goes to each selected layer that has it, in every section. A layer's own values: layers of the same type, or any layer for opacity, turn, size, blend and shown. Physics (`phys:…` and every physics setting, the kind tiles, Remove physics): every selected layer with physics (the section says "3 layers"). Effects: the same effect on each (same type, in the same order). Constraints, controller links, rig binds (also Rig lock and Smooth bend): the same part on each. Keyframe diamonds key them all. Names and words stay on one layer. (`SB.fields.targetsOf` / `peers` in js/ui/fields.js.)

## Round 125 changes

- **Physics: Pushable** (a fourth kind beside Body, Surface and Hang; also right-click › Physics): it stays where its keyframes put it until a moving body hits it, then it is pushed, bounces, tumbles and falls like a body. **Falls once pushed** off: no gravity after the hit (top-down games, space).
- **Bodies bump into each other**: bodies and pushables now run in one shared simulation (`SB.physics.world()`, main time, 120 steps a second, two passes for stacks) and push each other by **Heaviness** (`phys.mass`; the weight when missing). New physics has `bodies: true`; older projects keep their bodies passing through each other (Bumps into other bodies, off) so their animations don't change.
- **Unity and Godot physics**: a pushable exports as a body that starts asleep (Unity `sleepMode = StartAsleep`; Godot puts it to sleep on its first physics frame), with its mass and Falls once pushed. Checked in Godot 4.3: the box on the floor gets pushed, the floating box stays until a ball hits it.

## Round 124 changes

- **Mask menu**: Use as mask for the layer above comes first, then the layer below.
- **Warp: how much a layer follows** (`warpAmt`, 0 to 1, 1 when missing): an attached layer's panel has a Warp section (Bends with <grid>, select it or let go) with a Follows slider, 100 % to 0 %. Less for layers further back gives depth from one grid (works for sphere warps too, and in exports, which draw attached layers frame by frame).

## Round 123 changes

- **Masks don't steal clicks**: where a mask (its shape visible, or on top) covers a layer it cuts, clicking or dragging picks that layer. The mask is picked only where nothing it cuts is under the pointer, or when the mask itself is selected (`scene.hit` keeps an unselected mask as a fallback).
- **Mask › Use as mask for the layer above**, next to the layer below (`ops.makeMask(items, 'above')`). Each is greyed out when there is no layer there.

## Round 122 changes

- **Double-click a masked layer**: when the mask is on top (selected, or its shape visible), double-clicking picks the layer it cuts there, not the mask (`scene.hit(P, list, noMask)`). In a nested group it picks the group's own child.
- **A normal controller has no Timeline section** in its panel; only timeline controllers show it.
- **Stage right-click**: New timeline controller sits right under Add a controller (it was the first item).

## Round 121 changes

- **No "New box timeline controller"** in the right-click menus or the touch catalog: make a timeline controller, then set its Moves to Box (its keys are kept).
- **Right-click menus have no icons**: every menu opened by a right-click or a long-press (and its submenus) is text only. Dropdowns (the logo menu and the like) keep their icons. `SB.menu` notes the right-click (a capture listener) and passes `plain` to the submenus; long-press and the touch Menu button call `SB.menu.rightClick()`.

## Round 120 changes

- **Make it a controller** (right-click a layer › Controller) shows only on Interactive screens (the top-bar chip), where it belongs: it turns a layer into something the viewer drags. On Video, Game Engine and Blender screens it is gone from the menu.

## Round 119 changes

- **Timeline controllers look different**: their own icon (a film strip over a slider; a box one has its own) in the layer list, timeline, panel and menus, the panel calls them "Timeline controller", and their knob on the stage has a play mark instead of the cross.
- **A simpler link card**: a layer driven by a timeline controller shows only that it is connected, what it keys (per timeline) and Open its timeline. No points, On top / Exact, Smooth / Snap or influence (they don't apply to a timeline link).
- **Box timeline controller** (right-click the stage, Drive with a controller, the touch catalog; or set Moves to Box): two timelines, Left–right (`tracks`, `tlDur`) and Up–down (`tracksY`, `tlDurY`). The amber bar and the panel switch between them; their changes add up as the knob moves diagonally. Game check and engine export include the second timeline (the pose grid samples both).
- **Paste keyframes where you right-click**: right-click in the timeline (a layer's row, a value's row, or empty space) › Paste N keyframes here, at that time (snapped to a frame). On a layer's row they go into that layer; on a value's row into that value (copy X keys, paste them onto Y); on empty space back to their own layers.
- **Double-click a timeline controller** on the stage to open its timeline; double-click again to close it.

## Round 118 changes

- **Unity and Godot: scale and rotation play right.** Scale and rotation were in the clips, but the controller scripts the export adds (`storyboard_controller.gd`, `StoryboardController.cs`) applied every controller again on top of the clip, each frame: "local" links moved twice as far, and "global" links froze bones at their first pose (only position seemed to move). They also measured from the controller's first frame instead of its rest point, and the Unity script did not compile (two fields named `look`). Now the clips also key where each controller is, and the scripts only add what you change by moving a controller in the engine; checked in Godot 4.3 (every layer within 0.08 px and 0.05° of the editor, the stick figure and robot examples included) and by evaluating Unity's curves.
- **Flips stay flips, holds hold** in both engines (a flip was exported as a half turn; hold keys, Blink and on/off now jump on their frame instead of blending over one).
- **Thick outlines were cut off** by about 3 px in every exported picture: pictures now have room for the outline.
- **Frame by frame (no rig, no colliders)**, a new export option for Unity and Godot: each screen as one picture a frame (identical frames shared), nothing else. Godot splits big sheets instead of shrinking them.
- **Effects as a shader.** Change color (fill, tint, multiply), Black & white and Rainbow that change over time go to Unity and Godot as a small shader on the sprite with keyed values, so the layer keeps its bones and keys (they used to make it frame by frame). Glow, outline, blur and shadows that change still go frame by frame (yellow).
- **Game check** (a Game Engine screen): the top bar chip › Game check…, a block in the controller's panel, a note under each controller link and a box on a layer's panel list what won't work the same in Unity and Godot:
  - controllers that change a color, a size, text or effect settings (an engine can't follow them): new ones aren't recorded in game mode (a toast says why and what to do instead), old ones are listed with "Remove them from the controller";
  - controllers that fight over one value of a layer (two set its rotation; an exact position link hides keys on y…), with what to do instead;
  - keyframes on looks an engine can't play.
  A toast tells you when a change makes a new fight, and when a project opens or switches to game mode with problems. Nothing changes in video mode.
- **Even outlines only for video.** A stretched drawing keeps an even outline in a Video or Web screen; in a Game Engine or Blender screen it stretches with the layer, as it will in the engine.
- **Collision shape: Save and Back.** Editing a collision shape shows an orange bar above the timeline (and a frame on the stage), like a controller's timeline: **Save** keeps the shape, **Back** leaves and puts it back as it was.
- **New timeline controller first.** It is the first item when you right-click the stage, and the first one under Drive with a controller.

## Round 117 changes

- **A keyed layer can be moved, sized and turned again.** Its motion path runs right through it (the path is where the layer is now), so pressing on the layer often grabbed the path instead: the round bend dot in the middle of a part, a tick, or the line, and then nothing moved ("key both X and Y to bend this part"), or the path bent. On the layer's body and on its box handles the layer comes first now; there the path only takes a key point that is not at the playhead, or a path handle. What a change does is as before:
  - **Auto key on:** a keyframe at the playhead (made, or set if one is there).
  - **Auto key off, a keyframe at the playhead:** that keyframe is set.
  - **Auto key off, no keyframe there:** the change shows until you press Key (K), which keeps it as a keyframe, or move the playhead, which drops it.

## Round 116 changes

- **Stretching a drawing keeps its outline even, like a vector app.** A shape turned into an editable path (or any drawing) stretched one way (its width and height scaled differently, or skewed) used to stretch its outline too: thick on two sides, thin on the others. Now its lines are drawn at an even width: the width it had, times the smaller of the two scales (uniform scaling looks exactly as before). Paths and plain lines; brush lines with thin ends still follow the stretch.

## Round 115 changes

- **Turning the touch studio off hides its tool bar.** When the floating tool bar had wrapped into two columns, a rule that forced it to show stayed on after the touch studio was turned off, so its tools stayed on the stage. That rule now only counts in the touch studio.
- **Change the order of effects.** Effects work from top to bottom (a glow before or after an outline looks different). Each effect card in the panel has ▲ ▼ to move it, and a grip (⠿) to drag it onto another card. Effects and Transitions keep their own lists.

## Round 114 changes

- **"Toonzi 2D was updated" reads in the dark theme.** The note took the theme's text color for its background but kept white words, so in the dark theme it was white on near-white. It now flips like the other messages (dark with light words in the light theme, light with dark words in the dark one), and Later has a visible outline.

## Round 113 changes

- **Warp grid: how it bends.** A **Bend** setting in the grid's panel:
  - **Smooth** (curves through the points, as before: a 1×1 grid bows its sides),
  - **Straight** (each cell bends on its own, bilinear: its edges stay straight lines),
  - **Perspective** (one projective map from the four corners, like tilting a card: straight lines stay straight and the far side gets smaller; inner points add straight bends on top). Move a 1×1 grid's top corners inward and the picture leans back in true perspective.
  - The grid on the stage now draws its lines the way the layers bend (curved when Smooth). `o.bend` on the warp layer.

## Round 112 changes

- **A fill and its outline, really one thing.** The outline is now every line that touches the fill's edge (before, a line that went past the fill, like a tail drawn in the same stroke, was left out, so the fill moved alone). The Fill tool keeps that outline with the fill (`f.ol`, the lines' ids); older fills work it out when you click them.
  - Click the fill or its outline: both are picked. They move, turn, scale, copy (Alt-drag), recolor (Line color and Fill color in the bar) and delete together.
  - **Smooth** and **Fewer points** on the pair change the outline, and the fill is filled again from the new outline (before, the fill was smoothed on its own and no longer matched).
  - **Separate** in the bar makes them two things (`f.sep`); pick a fill and some lines and press **Join** to make them one. Ctrl-click still picks one part alone.
  - The "Fill + outline together" check is gone. A background filled up to the screen's edges stays on its own (it would otherwise take every outline it touches).

## Round 111 changes

- **A fill and its outline are one thing** (like an Illustrator shape's fill and stroke). In the Points tool, clicking a fill picks the lines around it too, and clicking an outline picks its fill: they move, turn, scale, copy (Alt-drag) and delete together, and the bar shows a Line color and a Fill color. Ctrl-click picks one part alone; **Fill + outline together** in the bar turns it off (remembered). The outline is the lines the fill is linked to that lie around it, not long lines passing by.
- **Main timeline.** A screen's first action is now its **Main timeline** (what it did before it had actions). On it, the bar above the timeline is plain: "Main timeline · 2 actions keep their own keys" with *Edit an action*. While you edit an action (purple), **Main timeline** in that bar takes you back. An older project without one gets it on the first click, as a copy of the action you are on. The actions tutorial says Main timeline.
- **Timeline controller.** A controller with a timeline of its own: right-click the stage › *Timeline controller*, Controller › *New timeline controller* on layers, or the controller's panel › **Timeline** › *Animate on its timeline*. It opens like an action (amber bar and stage frame, the timeline zoomed to its length, 1 s to start, the knob following the playhead): key anything on any layers. **Done** puts the layers' own keyframes back; now dragging the knob from left (0 %) to right (100 %) (or top to bottom) plays that timeline on top of their own animation. A value keyed only later starts from the layer as it is. `drv: [{ ctrl, tl: true, tracks }]`, `tlDur` on the controller.
- **Phone timeline bar: your own buttons.** Every row in ⋯ has ✓ (in the bar: tap to take it out) or + (put it in). *Usual bar* goes back. The guide points at ⋯ for a button you took out.
- **Phone tool bar: Select first, and tools you can take off.** In ⋯ All tools, the bar's own tools show ✓: tap to take one off (an empty group goes). *Back to the usual tools* resets.
- **Keys: Shift, Alt and Ctrl on a touch screen.** One **Keys** button at the bottom. Tap it for three big keys with what each does: tap a key for your next move (it lets go by itself), tap it twice to lock it (tap again to let go). Hold the Keys button with a thumb for Shift while you draw with the other hand. A chip on the stage shows what is on (tap it to let go). Every pointer event (stage, timeline, layers) reads as if the key were held.

## Round 110 changes

- **Shape › Line.** The Shape button's list has Line again (drag from one end to the other; Shift turns it in 15° steps). A new line takes the shape's color as its outline.
- **Pixel art: crisp shapes.** On a pixel art screen the Shape tool draws its shapes square by square on the Pixel art layer (made for you when there is none), instead of a smooth shape the screen blurs into pixels: a rectangle with straight edges, a circle with an even stair step, a triangle (Polygon), a star, an arrow, a line (Bresenham; Shift: level, upright or 45°; as thick as the Pixel brush). The bar has the color, **Filled | Outline** (one pixel thick) and **As pixels** (off: a smooth shape as before). `SB.pixel.shapeCells(kind, a, b, { even, outline })`.
- **Pixel brush: Shift draws straight.** Hold Shift while you drag: the line stays level or upright from where it began. On touch screens the **Straight** switch does the same.
- **Fill and Gradient on pixel art fill the selected layer.** The Fill tool, the Pixel brush's Fill and the Gradient tool fill the joined squares of one color of the selected Pixel art layer, up to the edges of the screen. On an empty layer (a sky behind a house) that is the whole screen, so a background takes one click or one drag. **All layers** in the bar fills what the screen shows instead (the way it worked before).
- **Vector Fill: a background in one click.** Clicking an open area, or a drawing with no lines yet, fills up to the screen's edges around whatever closes the area in (the fill remembers the edges, so it still follows its lines when you edit them). With nothing selected and a click on empty stage, it makes a **Background** drawing at the back.
- **Gradient tool: fills an empty area too.** Drag across an empty spot of a drawing (or of the empty stage) and it is filled first, like the Fill tool, then gets the gradient you drag. **Close gaps** is in its bar.
- **Pixel art tutorial, rebuilt.** The house is built from pixel shapes: an outlined square (Shift for a cube from the front), a filled triangle roof, then the Fill tool inside the walls. A sky layer behind it gets a halftone gradient right away (no fill first), and a new **Window** layer blinks: frame 1 lit, + for frame 2 dark, Play. Tip on Shift for straight lines.
- **Phone timeline bar: ⋯.** The bar keeps Go to start, Play, the arrows, the frame counter, onion skin, + Frame, Key, Auto key, the action picker and Frames | rows. Everything else is in **⋯** at its end, each with its name: Seconds | Frames, how a drawing's frames play, frame tools, Cut, Interactions, keyframe arrows, Loop, Record, Shot, Rows, Filter, Snap keys, Zoom. The tutorials point at ⋯ when a step needs one of them.
- **Phone: no Simple / Complex switch.** The touch studio has one view with everything.
- **Tutorials scroll a cut-off button into view** (a short window hides the end of the tool bar).

## Round 109 changes

- **Pixel art tutorial: a layer for the background.** New steps: add a second Pixel art layer (the tutorial names the layers House and Sky), right-click (on a phone, long-press) the Sky row in the timeline, Order › Send to back, then fill the sky on it, behind the house. Works with clicks and taps; on a phone the guide shows the way through ⋯ when Pixel art is not on the tool bar.
- **Points tool: Shift keeps it straight.** Hold Shift while dragging points or a handle and they move only across or only up and down. Shift on a point that was already picked no longer takes it out when you drag (a Shift-click without a drag still does). On touch screens a **Straight** switch in the Points and Pen bars does the same as holding Shift.
- **Phone timeline: Seconds | Frames.** In the rows view the transport has a Seconds | Frames switch (also in the Complex catalog as "Timeline in frames").
- **Phone timeline: pinch to zoom.** Two fingers on the timeline zoom it; the time between your fingers stays under them. (The rows redraw while you zoom, so the gesture follows the fingers' own elements.)
- **Actions: you always see which mode you are in** (like Figma's purple frame when you edit a component). A bar above the timeline and a colored frame and label on the stage:
  - **Purple, Editing action Walk**: the keyframes you change go into that action. *Switch* edits another action or adds one; **Done** (when the rig has strips) plays the strips again.
  - **Teal, Sequence**: the rig's action strips play. The bar lists them; *Edit an action* stops the strips and opens the action you pick. A strip's right-click menu has *Edit the action …* too.
  - On a phone the bar shows without the stage label (the floating tools would cover it).

## Round 108 changes

- **Tutorials work on phones and tablets.** In the touch studio every tutorial finds what it points at: the side panel opens on the right part of the settings, the frame strip or the timeline shows, the frame tools open, and a step that needs a button only Complex view has switches to it. The guide says tap, long-press and double-tap on a touch screen (the mouse picture says Tap, Hold, Double-tap). Every step of the 26 tutorials was checked on a phone, a tablet and a computer.
- **The guide shows the way to a tool that isn't on the bar.** When a tutorial asks for a tool:
  - inside another tool's button (Fill brush under the Brush): the ring goes on that button, the mouse picture says right-click (or hold), and the guide says so;
  - hidden by Simple tools: the ring goes on **All**;
  - in the touch studio's ⋯ (Particles, Text, Shape…): the ring goes on ⋯, then on the tool in All tools;
  - off the end of a bar that scrolls: the bar scrolls to it and the guide says the bar scrolls.
- **Particles tutorial, step 6:** the orange arrow can be dragged now (the stage was dimmed and locked), and the step goes on by itself once the flames lean.
- **Effects tutorial:** new steps teach changing an effect: Glow › Amount (how strong) and Color, a transition's Length (Pop in over one second), the ▶ that previews one transition, and Spin › Speed. The last tip explains turning effects off, keying them, and timing them as blocks in the timeline.
- **Touch studio:** a Go to start button by Play; Complex view has every button of the timeline bar (previous and next key, blank keyframe, loop, record motion, shot, rows, animated only, snap to keys, the Cut tool, Interactions, Actions, and zoom in the timeline) and the Made for chip in the top bar. Things opened from All tools (Shape, Particles, Import…) now open next to ⋯.

## Round 107 changes

- **New example: Gem hop.** Logo menu › Examples › **Gem hop**: a side-scrolling game loop. A rigged mascot hops with squash and stretch (its eyes follow a Look controller), gems burst into sparkles and a +1 when picked, and one **World** controller scrolls every background layer at its own speed (parallax: far hills, mid hills, near hills, ground, foreground leaves). A warp grid sways the grass, particles make fireflies, stars and landing dust, and a HUD sits on top. It is also in `ai/examples/gem-hop.json` for AI assistants.

## Round 106 changes

- **Keyframe the words of a text.** The Text box in the panel has a keyframe diamond: key the text, move the playhead, type new words, and the text switches to them there (each key holds until the next one). With Auto key on, typing (in the panel or on the stage) keys it by itself. A keyed text gets a **Text** row in its animation rows, with a box to change the words at the playhead.
- **Numbers that count up or down.** Text › **Count: A number that counts** shows a number where you write `{n}` (for example "Score: {n}" or "{n}%"). Set **From**, **To**, how long (**In**, seconds) and how it moves (slows down at the end, steady, smooth, speeds up), then **Count from the playhead**: two keyframes on the **Number** row do the rest. **Decimals** and **1,000** (thousands separators) set how it looks. Key the Number yourself for anything else (count up, pause, count down…).
- Exports: video, GIF and the rest show it as it plays. Unity, Godot and Blender get a text whose words or number change frame by frame (it is listed with the layers drawn frame by frame); Lottie gets a picture for each different text.

## Round 105 changes

- **Mirror for pixel art.** The Pixel brush has **Mirror** in its bar, like the Brush: what you paint, erase or fill is done again on the other side of the mirror line (Upright, Level or any angle; drag the line's dots on the stage). On the pixel grid the line snaps to the edges and middles of the squares, so both sides match square for square. The Eraser on a Pixel art layer mirrors too.

## Round 104 changes

- **Pick the frame rate when you start.** The start dialog (New project) has **Frame rate**: 8, 12, 24, 30, 60 or any number. It sets the screen's frame rate and the speed of new drawings (when they loop, play once or ping-pong). Project settings › Timing has **New drawings** to change that speed later. Files that don't say a drawing's speed still open at 8 fps.
- **Touch studio: holding a tool button no longer opens the stage's right-click menu**; it only shows the tools inside the button.
- **Long-press a path with Points to act on it.** With the Points tool, a long-press on a line or path picks it and opens the menu for the picked parts (join, order, boolean, new layer, delete…). Pick several with a drag around them first, then long-press one of them.
- **Big stage: an onion skin button** next to + Frame.
- **Big stage: no Edit | Preview switch** on the stage any more (Escape still leaves a preview).
- **Points bar: no Done and no order buttons.** Bring to front / send back are in the right-click menu (Order).
- **Touch studio: a simpler rig bar.** Pose | Bones, how a drag poses (turn, move, scale), Key, and ⋯ for weights, controllers, planted feet, mirror posing, lock and always show.
- **Touch studio: every settings category in the side panel**, in Simple view too: Rig, Effects, Transitions, Physics, Controls, Mask and the rest.

## Round 103 changes

- **A Shown row in the animation rows.** Open a layer's animation rows in the timeline: the Transform group now starts with **Shown**, the layer's show / hide keys. A green bar shows when the layer is on screen, the diamonds are its keys, the box turns it on or off at the playhead (with Auto key, or then press its key button), and the key button adds or removes a key there. The eye on the layer and this row are the same keys.

## Round 102 changes

- **Touch studio: a Menu button.** The bottom bar (sideways: the top bar) has **Menu**: everything right-click does, for the selected layer (or the stage, or the drawing parts you picked). A long-press on the stage still opens it, and now allows a bit more finger wobble (14 px) before it counts as a drag.
- **Touch studio: new drawings play once.** A drawing made in the touch studio (+ Drawing, or drawing on an empty stage) starts in Play once instead of Loop.
- **Touch studio: the arrows follow the view.** In the Timeline view the arrows step one frame of time (Back one frame, Forward one frame); in the Frames view they go to the previous and next drawing of the layer.
- **Touch studio: drawing mode, Key and Auto key always at hand.** The frames bar now has the drawing's mode (Hold, Loop, Play once, Ping-pong), **Key** (a keyframe at the playhead) and **Auto key**, in Simple and in Complex view. On a phone they get a row of their own under the play controls.

## Round 101 changes

- **Touch studio, for phones and drawing tablets (like FlipaClip).** It turns on by itself on touch screens; Settings › Appearance › Touch studio (On for touch screens, Always on, Off) or Logo menu › Touch studio switches it anywhere (`?touch=1` in the address tries it on a computer).
  - **Upright:** the top bar (menu, Simple / Complex view, Layers and settings, Settings), the stage, the frames of the selected layer, and a bottom bar with Undo, Redo, Copy and Paste. **Sideways:** Undo, Redo, Copy and Paste move into the top bar so the drawing gets the height.
  - **A floating tool bar with five buttons:** Brushes (brush, fill brush, pixel brush, pen), Eraser, Fill (fill, gradient), Smooth / Width / Pull, and Select (select, points). Tap one to use it; tap it again or hold it to pick the tool inside (it remembers your pick; on a pixel art layer Brushes is the pixel brush). Drag its grip: by the left or right side it stands up, at the top or bottom it lies down; it stays where you leave it (upright and sideways separately). On a short screen it makes two columns.
  - **⋯ All tools:** every tool and action by category (Draw, Select and edit, Add, Animate, View). Tap to use; **+** pins it to the tool bar, ✓ takes it off.
  - **Frames:** big thumbnails of the selected layer's frames, with play, previous / next frame, the frame number, onion skin and + Frame. Tap the frame shown again for its menu (copy, paste, duplicate…); ⋯ shows the frame tools (how they play, next drawing…). **Frames | Timeline** switches to the full timeline in one tap (drag its top edge to make it taller).
  - **Simple and Complex view:** Simple is for drawing (frames, layers, onion skin). Complex adds keyframes, Auto key, actions, and the animation settings in the side panel. Everything stays in ⋯ in both.
  - **Side panel** (the layers button): a drop-down picks what it shows: **Layers** (tap to select, eye, ⋯ menu, + Drawing, + Pixel art), one part of the layer's settings, or Every setting.
  - **Copy and Paste:** with a drawing tool they copy the drawing of this frame and paste it into the frame shown (go to the next frame and paste); otherwise the selected layers, keyframes or parts. Hold Copy for Cut, Duplicate, Delete and Select all.
  - **Gestures (like Procreate):** two-finger tap undoes, **hold two fingers to keep undoing**; three-finger tap redoes; **three-finger swipe down** opens cut, copy and paste; **four-finger tap** hides everything but the drawing (tap the eye or four fingers again to bring it back; `F` does it too); a **quick pinch in** fits the drawing to the screen.
  - **Pen:** once you draw with a pen, fingers move and zoom the stage and only the pen draws, and a hand resting on the screen is ignored while the pen draws (Settings › Appearance › Pen: also Only the pen draws, or Fingers draw too).
  - The first time, a small card shows the gestures (⋯ › Gestures shows it again).

## Round 100 changes

- **No dashed box while you draw.** With a drawing tool (Brush, Eraser, Fill brush, Fill, Pixel brush, Pen, Smooth, Width, Pull, Gradient) the dashed purple box around the selected layer no longer shows, so it doesn't get in the way of your lines. Other tools (Bones, Hand…) still show it.

## Round 99 changes

- **Draw on and Draw off keep their own direction.** With both on one layer, the Direction of one changed the other too (Draw off's setting won even during Draw on). Now the transition that is drawing the lines at that moment sets their direction.
- **N (Next drawing) in every mode.** On *Hold* it moves the playhead on and starts a new drawing with its own keyframe, as before. In *Loop*, *Play once* and *Ping-pong* it adds a new frame at the end of the frames and shows it (blank, or a copy of the last one when the copy button is on).

## Round 98 changes

- **No onion skin for a hidden layer.** A layer that isn't shown at the playhead (its Shown keys, or its eye) shows no onion skin either.
- **A simpler frames bar.** The frame switch controller button, *Next drawing*, *on 1s…4s*, the copy toggle and *Tidy* show only when the playback is *Hold* (a frame library), where they are used. The onion skin button left the frames bar (it is in the timeline bar). The long hint is gone too; Loop, Play once and Ping-pong still show how long they last.
- **Copy as a picture.** Right-click › *Copy* now has *Copy as PNG picture* (twice the size, see-through) and *Copy as SVG*: the selected layers as they look at the playhead, cropped to them, ready to paste in Figma, Illustrator, Photoshop or a document. If the browser won't allow the clipboard, the file is saved instead.
- **Shorter right-click menus.** *Copy this drawing to frames…* and the *Documentation* item at the end of every right-click menu are gone (the logo menu still has Documentation).
- **Draw on / Draw off direction.** Both effects have a *Direction*: from the start of the lines to their end, or from their end back to the start (the lines draw on in that order too).

## Round 97 changes

- **One eye for showing and hiding.** The second eye (right of the layer's name) is gone; the eye in the layer list now works with Shown. On a layer with Shown keys (or with Auto key on, past its start) a click keys Shown at the playhead, so the layer disappears or appears from there on, and the eye shuts wherever the keys hide it. Without keys it hides the layer everywhere, as before. The particles tutorial's "hide the leaf" step accepts either.

## Round 96 changes

- **Brushes are made of settings, not looks.** The editor's *Look* tiles are gone; each kind has settings instead:
  - **Solid:** *Softness* (0 = a sharp edge, up to an airbrush) and *Ends* (round, square or flat).
  - **Texture:** grain inside the line, or a picture along it. Copies can sit *on the line*, *left and right in turn* (leaves on a vine), on *both sides* or *one side*, at an *angle*, on a *stem*, with *size change*, *turn* and *color change* (each copy a little lighter or darker). Stretched and repeating pictures as before. New: **Start, repeat, end** (like Illustrator's pattern brush): a start picture, one that repeats a whole number of times, and an end (the new *Arrow* brush).
  - **Bristles:** how many, how dry, and the wash under them.
  - **Broken line:** dashes (length, space) or sketchy (roughness, how many lines).
  - A picture's color: the line color, the line color with the picture's shading kept (new; for pictures drawn in grays, like the new shaded rope), or its own colors.
- The **Leaves**, **Rope**, **Marker**, **Airbrush** and **Sketchy** brushes are now made from these settings (so you can change every part of them), and there is a new **Arrow** brush. Older brush lists get them once (their sizes stay); older lines keep their look.
- Pictures along a line no longer show light seams between their pieces (the pieces overlap by a hair).
- **Shown eye on each layer:** right of the layer's name, an eye shows its Shown at the playhead (shut where its keys hide it). Click it to hide or show the layer from there on (a keyframe). It appears when you point at the row and stays once Shown is keyed or off.

## Round 95 changes

- **Frame by frame fixed and easier.**
  - **The bug:** with Auto key on, drawing on a frame library made a new frame and a keyframe, but sometimes (frame 4 or 5, for example) the line still went into the frame before. A keyframe's time is stored to the millisecond, and rounding could put it just after the playhead (frame 4 at 24 fps: 0.16667 s became 0.167 s), so the new frame didn't show there yet. A keyframe now counts from its time even when it was rounded up a hair.
  - **Next drawing (N)** in the frames bar: moves the playhead on (on 1s, 2s, 3s or 4s) and starts a new drawing there, blank or as a copy of the one before, with onion skin on. That covers straight-ahead animation; for key poses first, draw between two drawings and the in-between gets its own frame between them.
  - **Tidy:** puts a frame library in the order the frames play and removes frames nothing shows (keyframes in every action, controller points and mouth shapes keep their drawings).
  - The previous and next frame buttons grey out when there is no frame that way (no more wrapping round).
- **Frame view includes whole frames.** The separate *Whole frames* button is gone: with the frame view on, the playhead, keyframes and clips always stop on whole frames.
- **Shown keys (appear and disappear).** Every layer has a keyable *Shown* (Properties › Appearance, or right-click › *Disappear from here* / *Appear from here*). Each action keeps its own keys, so frame by frame with actions can be one drawing layer per pose, shown when it's its turn (or one frame library with its Frame keys per action). Exports to Unity and Godot get it as on and off; hidden layers aren't clicked on the stage.
- **Brushes.**
  - The Brush pen has no wobble any more.
  - Three new *Painted* brushes are drawn along the line instead of from pictures: a **Dry brush** (bristles over a thin wash that break up as the brush runs dry, more at the end and the edges, like Krita's bristle brushes), a **Rope** (twisted strands with grooves and shine) and **Leaves** (a stem with leaves on both sides in turn, each with a vein, and one at the tip). Brush lists from before get the new looks once (their size stays).
  - Picture brushes stretched or repeated along a line no longer break into wedges on the outside of bends: each piece now fits exactly between two cuts across the line.
  - The brush menu marks animated brushes.
  - Editing a brush restyles the lines you drew with it, on every screen. Lines now remember their brush; older lines are matched by their look. A line whose dash length or space you changed yourself keeps its own look.

## Round 94 changes

- **Draw on a layer bent by a warp grid or sphere.** Drawing on a bent layer used to put your line where it would be unbent, so it showed up somewhere else. Now the brush, eraser, Fill brush, pen, Points, Smooth, Width, Pull, trim and the pixel brush all work on the layer as you see it: your line lands exactly where you draw it, and Toonzi works out the unbent shape behind it (it inverts the bend). When the bend changes (a controller, keys, Reset, Front), what you drew bends with the rest. Shift for a straight line stays straight where you see it. Points and pen paths show where the bent line is, and the layer's selection box covers the bent shape (clicking on it picks it there too).

## Round 93 changes

- **Desktop app item: shorter and at the bottom.** The logo menu's item is now just *Desktop app*, at the bottom of the menu. On a phone or tablet it is *Add to home screen* instead (Chrome's own box on Android; on an iPhone or iPad a note shows Share › Add to Home Screen).
- **Installing is clearer.** The browser's install offer is now caught as soon as the page starts (it could come before the editor loaded, and then the menu item couldn't use it), so *Desktop app* opens Chrome's or Edge's *Install app?* box. When there is no box to show (it was closed once, or the browser has none), the note draws the address bar with the install button to press, highlighted, and the menu path if the button isn't there. It also says that Chrome and Edge open the installed app in its own window right after installing (they always do).
- **Works offline, for real.** The offline copy used to keep only the files you had opened since it started, so the first time (and things like tutorials you hadn't opened) could be missing. Now it saves every file of the editor at once: the ones index.html loads, everything in the new `offline.json` (tutorials, guides, examples, pictures, docs page) and the fonts. The note shows *✓ Works offline* when the copy is complete. `node tools/toonzi.mjs offline` remakes `offline.json` after adding or removing files.
- **Tool bar groups.** In the default tool bar, the Pixel brush and the Pen are now under the Brush (with the Fill brush), and Points is under Select (the arrow). Tool bars you changed get the same groups. The Vectors and Pixel art tutorials say where to find them.

## Round 92 changes

- **Frames bar: one row again, and out of the way.** The frames bar shows the frames of the selected layer, as before (with several layers selected, the main one). When the selected layer has no frames (a controller, a group, a warp grid) or nothing is selected, the bar hides and the layer list gets the room. The big stage's Frames view and the phone's Frames tab still show the hint.
- **Export: what is not recommended, and buttons for it.** For Unity, Godot and Blender the warning box now also lists layers that bend with a moving warp grid or sphere (frame by frame there; the trash button stops the bending). Rive, Lottie and SVG get the same box for what they leave out (effects, particles, masks), each effect with its own delete button. Every box has **Mark them red** (every listed layer turns red in the timeline until *Clear the red marks*) and **Remove all** (deletes every listed effect; Undo brings them back).
- **Morph frames for Unity and Godot.** The *Morph frames* row (in-between pictures per morph) is always there for Unity and Godot, and the number is saved with the project as its default. A layer's own count (right-click › Game engine frames…) shows that default as its placeholder.
- **Resize the sphere warp with a box.** A selected sphere warp has a box with eight handles: drag one to resize it (the opposite side stays put; Alt: from the middle; Shift: keeps its shape). Dragging inside still turns it.

## Round 91 changes

- **Warp grid: move several points at once.** With a grid selected, Shift-click points (or Ctrl-click) to pick several, drag a box around them on empty space, or press *All points* in the bar. Dragging one picked point moves them all (Soft still spreads the move). Hold Shift while dragging to move only across or only up and down. The bar shows the picked point's x and y, or moves several by a number.
- **Controllers show each grid point's change.** In the controller's *Values at each point*, the grid shape gets its own list under the table: for each point of the controller, the grid points that moved, with x and y (how far from the rest point). Type to change one, × puts it back. Recording a point lists the same under *Changes at this point*. Pointing at a row lights up that grid point on the stage.
- **Frames bar for several layers.** Select several layers with frames (drawings, pixel art, shapes, text) and the frames bar shows a row for each, in layer order. The main layer's row has the frame tools; clicking a frame or the label of another row makes it the main one.
- **Desktop app, simpler.** Logo menu › *Install as a desktop app* now opens the browser's own "Install app?" box right away (Chrome, Edge), like Construct 3. Once it is installed (or you are in the app) the menu item is gone. Where the browser can't install, a short note says how. The separate program (the Electron `.exe` in `desktop/` and its GitHub workflow) is removed: the web app is the desktop app.
- **Sphere warp.** A new kind of warp grid: a ball the attached layers sit on, as if drawn on it. Turn it left–right and up–down (drag inside it on the stage, the bar, or the panel); key it, or let a controller turn it. Facing the front it changes nothing; turned, the parts near the edge wrap round it. Right-click › Warp grid › *New sphere warp around it*, the *Sphere* choice in the size box, or *Kind* in a grid's panel. Unity and Godot get the attached layers frame by frame, as with grids.

## Round 90 changes

- **One warp grid for several layers.** Select several layers, right-click › Warp grid › *New warp grid around them (N layers)*. After you pick a size, one grid is made that covers all of them, sits behind them, and has every layer attached. Layers that can't bend are skipped.
- **Desktop app in the logo menu, always.** Logo menu › *Desktop app (its own window)…* now shows in every browser. When the app is already installed (or you're in the desktop program), it is called *Desktop app…*: it says how updates arrive and can open another window.
- **Alt on side handles.** Dragging the top, bottom, left or right handle with Alt held scales around the pivot (the pivot stays put), the same as Alt on corners. Alt + Shift scales evenly.
- **Shift-click selects a range of keyframes.** Click a key, then Shift-click another: every key between them is selected. On the same row that means the keys between the two times; on another layer it also takes the keys in the rows between. Ctrl (Cmd)-click still adds or removes one key.
- **New particles tutorial** ("Particles: a campfire", about 7 minutes). It covers the bar above the stage, dragging the arrow to set direction and speed, Spread, a moving emitter that leaves a trail (Motion › Layer moves › Leave a trail), particles made from your own drawing (Look › Shape › Your pictures…), snow and sparkles.

## Round 89 changes

- **Warp grids blend smoothly with controllers.** A grid driven by a controller jumped between its points' shapes: a new grid's straight shape was stored as an empty list, and points kept only the offsets that had changed. Grid shapes are now always complete (every point), copied when a controller point is saved, and lists blend number by number (a missing number counts as 0), in keyframes and controllers alike.
- **New warp grid: pick its size.** A small window with 2 × 2, 3 × 3, 4 × 4, 6 × 6, 4 × 2 and 2 × 4, or your own across and down.
- **Attach layers works as expected.** Its bar button is **Done** and works (clicks on the bar no longer pick the layer under it); while picking, a layer that is already attached shows a link icon and says so ("click to let it go"). Any picker can now show a note for what's under the pointer (`note`), and use another button name (`doneLabel`).
- **Logo › Open as an app (its own window)…** The window now has **Open in its own window** (right away: a window with no tabs or address bar) and, where the browser offers it, **Install the app**.
- **Typing while zooming.** The typing box over a text stayed where it was when you zoomed or panned (the selected letters showed in the wrong place and size). It now follows the stage on every frame while you type.
- **Text boxes (like Figma).** Drag with the Text tool to make a **text box**: lines break to fit its width. Resizing it from a corner or side changes the box, not the letters; the panel's **Sizing** switches between Auto width and Fixed box (with Box width and height). A click still makes auto-width text.
- **Corner handles scale like Figma.** Dragging a corner keeps the opposite corner where it is; **Alt** scales around the pivot (the anchor point) instead; **Shift** keeps the ratio either way. Side handles are as before.
- **The Cut tool is in the timeline bar.** The scissors there are now a switch for the Cut tool (click clips to cut them; click again or press C to stop); it's no longer in the tool bar on the left. Cut at the playhead stays on S. The Video basics tutorial points to the new place.
- **A smaller logo menu button** (15% smaller).

## Round 88 changes

**The microphone turns off when recording stops.** The browser's "using your microphone" mark stayed on after a voice recording. Now the microphone opens only when you press Record voice and closes as soon as recording stops: the mic button, Stop, Space (pausing stops it too), the end of the timeline, or leaving the page. Pressing the mic twice while the browser asks for permission no longer opens a second microphone.

**Draw shapes and text by dragging.** Shape (pick one) and Text in the tool bar now stay on until you place them: drag on the stage to draw the shape (Shift: even, Alt: from the middle; a line follows the drag; a click gives the usual size), or click where a text goes (drag a box: its height sets the size) and type. Then it's back to Select; Esc or Cancel stops. (`js/tools/place.js`)

**Erasing a text or shape asks to make it a drawing.** The eraser used to look as if it cut a live text or shape, then nothing happened. Now it asks "Turn this text (shape) into a drawing?"; yes converts it and cuts what you erased.

**Text to drawing.** Right-click a text › Convert to drawing (vector): the letters become filled paths (holes stay holes), with the outline and the highlight box as their own paths, in their colors. The layer keeps its id, place, timing and effects (a typewriter becomes Draw in). (`js/model/vectorize.js`)

**New icons.** A new eyedropper (Pick a color from the screen); a new Particles icon, and one per look (fire, smoke, snow, rain, confetti, sparkles, bubbles, magic trail), shown in the Add menu, the layer list and the panel badge.

**Particles: where they're born, a clearer panel, a quick bar, a tutorial.**
- Born on: a point, a line, inside a circle, the edge of a circle (a ring) or inside a box (Width and Height), with a dashed outline on the stage. Rain, snow, fire and bubbles start on a line now. Godot (emission shapes) and Unity (ToonziParticles places each new particle) carry it.
- The panel has shorter names (Look, Send, Per second, Life, Born on, Layer moves, End size ×, Color 2…) and a small ? next to settings that need a word of explanation. Help points work for any panel setting (`help:` on a field).
- With a particles layer selected, the bar above the stage has Look (with icons), Born on, Length/Width/Size, Amount, Speed, Spread, Gravity, Size, both colors and On.
- New tutorial: Particles: a campfire (Effects and video).
- Fixed: the dashed spread lines around the particle arrow didn't draw.

**Warp grids (like Moho's Smart Warp).** A new layer: a grid you bend point by point (Soft moves the points around too); layers attached to it bend with it (drawings, shapes, text, pictures, pixel art, also together with bones). Its shape is one keyframeable value (`warp`, a list of offsets blended between keys), and a controller's points can each hold a grid shape, so one knob morphs a whole character. Right-click a layer › Warp grid › New warp grid around it / Bend with…, or right-click the stage › Add a warp grid; Attach layers… clicks layers in. The grid never shows in videos or exports. Unity and Godot: attached layers whose grid moves go frame by frame (marked yellow). Tracks and controllers now blend lists of numbers. (`js/rig/warp.js`)

**Physics in Unity and Godot: keyframes or the engine's physics.** Export › Physics: Keyframes (as before) or Unity physics / Godot physics. Bodies get a Rigidbody2D (Godot: RigidBody2D) and a collision shape from the layer's outline, with the same weight, bounce, friction, drag, start speed and spin; surfaces become colliders (kinematic when animated); the screen's floor or walls become edges. Unity: `ToonziPhysics.cs` sets it up when the game starts; Godot: `toonzi_physics.gd`. Layers hanging on a rope, attached to a rig or with keyframed physics stay keyframes (the export says which). Tested in Godot 4.3: the ball falls, lands on the slope and rolls.

**Desktop app updates.**
- The installed web app shows a note when a new version arrives (Reload / Later), and checks every hour.
- The desktop program (Electron) updates its editor by itself: on start (and Help › Check for updates) it asks the website for the newest version, downloads it once, keeps it in its own folder and offers to restart; projects and settings stay. (`desktop/update.js`)
- `.github/workflows/desktop.yml` builds the Windows, Mac and Linux installers and puts them on a GitHub Release when you push a tag like `v88`. Install as a desktop app… links to the Releases page.

**Documentation.**
- A search bar (press /), with results by section and topic, and the words lit up where you land.
- A favicon.
- The contents are groups that fold, each with its own color; every section opens its topics.
- Interactive pictures: eases, an IK arm, a controller blending a face, a warp grid and particle spawn shapes.
- New: Warp grids, Born on and the quick bar for particles, engine physics, drawing shapes and text by dragging, text to drawing, updates.

## Round 87 changes

**The Lip sync example project is gone** (Logo › Examples no longer lists it, and `examples/lip-sync.js` is removed). The **Cartoon mouth** saved object (Saved objects › Examples) and `ai/examples/cartoon-mouth.json` stay; the Lip sync panel's help and the docs now point only to them.

## Round 86 changes

**Lip sync that follows the voice.** The old listener measured where a vowel's first resonance sat, but in a real voice that band is dominated by the voice's own pitch, so most vowels came out as O or U and the mouth hardly changed (checked on the video sent with this request: one shape held for 1.4 s while the voice kept talking). The new one reads a voice the way animators do:
- how open the mouth is follows the loudness, against the syllable around it (±0.25 s) and overall;
- the lips close (M B P) in the dips between syllables;
- the vowel's brightness (energy above 1 kHz against 250 Hz–1 kHz, measured against this voice's own middle) picks round O and U, open A I or wide E;
- hiss (s, sh, f, t) shows the teeth (F V when it's soft);
- keys land on the screen's frames, with the shape that fills most of each step, and the mouth moves one frame ahead of the sound. Detail: on threes and fewer kinds of shape at low detail, on twos in the middle, on ones at high detail.
Tested on the voice from the video and on a synthetic voice ("Hello there! I'm Toonzi…"): the mouth changes with each syllable and closes for the M of "I'm" and "make".

**Lip sync example and a cartoon mouth.** Logo › Examples › **Lip sync**: a face that says a line, with the voice packed in, a mouth with nine shapes keyed by Lip sync, blinking eyes, and two controllers made by Move with sound (Bob: volume, one way; Tilt: pitch, both ways). Saved objects › Examples › **Cartoon mouth**: the nine shapes (Rest, M B P, A I, E, O, U, F V, L, C D G K S T) as drawing frames with fills, named and already mapped for Lip sync. The same mouth is in `ai/examples/cartoon-mouth.json` for AI assistants.

**Move with sound both ways.** Moves: **One way** (From → To, quiet → loud, as before) or **Both ways**: it sits at **Rest** (Center by default) and goes toward **Low** (Left) or **High** (Right), any spot of the controller for each. New measures that go both ways: **Pitch** (the note of a voice or tune, found with YIN; low notes to Low, high notes to High, around the clip's own middle note), **Brightness** (dull ↔ bright) and **Stereo** (left ↔ right). A loudness band (bass, melody, highs, volume) used both ways swings around its own average; a two-way measure used one way goes from its low end to its high end. The panel switches Moves to Both ways when you pick a two-way measure.

**Toonzi 2D as a desktop app.**
- Installable web app: `manifest.webmanifest` (name, icons, opens `.json` projects) and `sw.js`, which keeps a copy of the editor's files (it asks the network first, so updates arrive at once, and uses the copy offline). Logo › **Install as a desktop app…** installs it right away in Chrome and Edge, or says how (Safari: File › Add to Dock). The one-file editor and pages inside other pages don't register the offline copy.
- `desktop/`: an Electron program. It serves the editor's files to its own window from the computer (127.0.0.1, a fixed port so Recent projects and settings stay), opens links to other sites in the normal browser, and opens a `.json` project given to it (Open with, or dropped on its icon). `npm start` runs it from the editor next to the folder; `npm run dist` copies the editor into `desktop/app/` and makes an installer (Windows .exe, Mac .dmg, Linux AppImage). Tested: it starts and opens a project.
- New icons: `assets/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `icon-1024.png`.

## Round 85 changes
- **Sound analysis** (new js/io/audioscan.js): the chosen sound (an audio or video layer, or all sound; `SB.media.mix` can now mix one layer at full volume) is measured 60 times a second with an FFT, here in the browser: bass (20–250 Hz), melody (250–4000 Hz), highs (4–11 kHz) and volume, plus where a voice's energy sits. Results become keyframes, so they play everywhere (videos, Unity, Godot) and stay editable.
- **Move with sound** (a controller's panel, new js/ui/audiodrive.js): Sound, Follows (Bass, Melody, Highs, Volume), From (quiet) and To (loud) spots, Strength, Smooth, Ignore below → **Make keyframes** keys the controller's x/y between the two spots (simplified, linear keys); again after a change replaces its own keys where the sound plays. Settings kept in `c.audio`.
- **Frame switch controller** (js/rig/ui.js `makeFrameSwitch`): a drawing or pixel art layer with frames (Hold): right-click › Controller › Make a frame switch controller, or the controller button in its frames bar. One point per frame (`c.frameSwitch`, a hold link that sets `frame`); its panel lists the frames and offers Update when the drawing gets more frames.
- **Lip sync** (a drawing with frames, or a toggle / frame switch controller): a mouth shape for each frame or point (Rest, M B P, A I, E, O, U W Q, F V, L Th, C D G K N S T…; `t.mouth`), the Voice and **Detail** (`t.lip`) → **Make lip sync keyframes**: held keys on Frame (drawing) or the knob (controller) at each change. It reads loudness and the voice's spectrum (no speech recognition): quiet → Rest, low hum → M B P, energy low down → O / U, high up → E (L), hiss → F V or teeth, open → A I; low detail uses fewer shapes and holds them longer. Missing shapes fall back to the nearest one drawn.

## Round 84 changes
- **A locked rig can't be posed** (js/rig/ui.js): locking a rig layer (its padlock in the layer list) only kept its bones' setup; you could still drag the bones and pose it. Now a locked rig stays put: dragging its bones (or a Rig-locked layer attached to it) shows "The rig layer is locked…" and changes nothing. The rig panel says so too.
- **Lock the setup** (`rig.setupLock`): the old "Lock the rig" button in the rig panel and the bar above the stage is now **Lock the setup**, a separate lock: pose and keyframe the rig, but its bones can't be moved, added, deleted or changed (Delete in the bone tool included). Projects that had a rig locked are now fully locked; use Lock the setup instead to keep posing them.
- The rig panel's lock notes stay in sight (they were long hints, so they were folded into the section's "?").

## Round 83 changes
- **Pixel art layer has its own icon** (js/core/icons.js `pixlayer`): the tool bar's **Pixel art** button (a new pixel art layer) shows a pixel grid, not the Pixel brush's squares. Its bar id is now `add:pixlayer`; bars you changed get it next to Drawing.
- **Flip keeps the box right** (js/model/ops.js `flip`, `mirrorArt`): Flip used to make the layer's scale negative, so the box and its handles worked backwards and a turned layer flipped along its tilt. Now a drawing flips its own lines in place (every frame; gradient fills turn with it, js/render/paint.js `mirror`), and pixel art its squares and pixel gradients, so the scale stays positive; the pivot moves to the mirrored spot (a pivot at a shoulder stays at the shoulder). A turned layer turns the other way (its rotation keys too), so the flip is level on the screen. Other layers (shapes, text, pictures, groups, rigs) still flip by their scale, with all its keys. A drawing that bends with bones (deform) flips by its scale too.
- **Marching dashes on lines with thin ends** (js/render/strokes.js `dashSpec`, `varStroke`): a line with Thin start or Thin end is drawn as a filled outline, which can't be dashed, so the Marching dashes effect and the brush's Marching dashes animation showed a solid, still line. Such lines are now drawn in short pieces at their width, each going on with the moving dash pattern. The same goes for paths (outlines) with thin ends, and jittery or animated brushes now get the effect's dashes too.

## Round 82 changes
- **Transitions go anywhere on the clip** (js/ui/timeline.js): an effect's timing bar (Effect timing rows) now follows the pointer on the timeline itself. On a cut clip the layer's own time joins the pieces end to end, so dragging by the pointer's seconds stopped short of pieces placed later (it could only reach the pieces' total length from 0, and was drawn there while dragging). Now the time under the pointer is turned into the layer's own time through the piece under it, so a transition can sit at the start of any piece, and its ends follow the pointer too.
- **Transitions show while you move the playhead** (js/tools/base.js `noFxSet`): with a drawing tool picked (brush, pen, fill…), effects that move the layer (transitions, shake, wave…) were hidden whenever the playhead wasn't playing, so a transition only showed on Play. Now they pause only while you draw a stroke (the pointer is down, or a pen path is open); moving the playhead shows the transition's progress with any tool.
- **Drawing inside a shot** (js/tools/base.js `drawTarget`, js/tools/pixelart.js): the Brush, Pen and other drawing tools, and the Pixel brush, make their new layer inside the open shot (not the main timeline), placed so it lines up with the screen (a drawing in the middle, pixel art on the screen's grid). The Pixel brush also only reuses pixel art layers of the open shot.
- **Pixel art layer button** (js/ui/shell.js): the tool bar has **Pixel art** right under **Drawing**: each press adds a new pixel art layer (in the open shot, if any) and picks the Pixel brush, so a screen can have several (background, character, foreground). It shows in bars you changed too, next to Drawing.

## Round 81 changes
- **Shot view: its bar stays on top** (css/app.css, js/ui/timeline.js): inside a shot, the bar with **Main timeline**, the shot's name and **Fit shot** now stays at the top of the timeline when you scroll down the layers, with the ruler right under it. **Fit shot** worked (it trims the shot to the time its layers cover) but said nothing; now it tells you what it did, or that the shot already fits.
- **Animated only in the default timeline bar** (js/ui/shell.js): the filter button (show only animated properties in open rows) is now next to the frame view buttons in the Toonzi 2D layout.
- **Back from a shot, back to where you were** (js/core/tree.js `keepView` / `backToView`): opening a shot remembers the timeline's zoom and scroll; Back (or Esc) puts them back as they were, at every level of shots inside shots.

## Round 80 changes
- **Unity: one copy of the shared scripts** (js/io/gamelink.js): picking the Assets folder (or a folder inside it) when exporting into a Unity project wrote a second `Assets` folder in it, so the shared scripts landed twice (`Assets/StoryboardStudio` and `Assets/Assets/StoryboardStudio`) and Unity stopped with *Assembly with name 'StoryboardStudio.Editor' already exists*. Now the export always writes from the project folder: shared scripts (rig setup, controllers, particles) only in `Assets/StoryboardStudio/`, the animation's files in its own folder. An Assets folder is never taken for the project. After writing, copies left in other places by older exports (shared scripts, or this animation in an old place) are listed with **Remove them**. A particles-only export now writes the shared folder's .meta too.
- **Export into any folder of the game project** (Unity and Godot): pick the project folder or any folder inside it (`Assets/Art/Characters`, `res://scenes/chars`). The project it is in is found (`FileSystemDirectoryHandle.resolve`; Toonzi asks once for the project folder when it doesn't know it yet) and Folder is set to that place.
- **Sprite sheets: every animation** (js/io/export.js `actionJobs`, js/io/sheeteditor.js): each action of a screen gets its own sprite sheet file (and JSON), next to one per screen (Actions: *A sheet each* / *Only the one shown*). **Arrange frames** opens all of them: pick an animation at the top or step with ‹ ›; each keeps its own layout, and Save layout keeps every one you looked at. Also fixed: a stray "null" in the arranger's bar.
- **Bone tree looked broken in Chrome**: its styles were missing because Chrome kept an older cached `css/app.css` while the newer scripts loaded. `index.html` now loads every script and the stylesheet with a version (`?v=80`), so each update arrives whole (tools/toonzi.mjs ignores the version when it inlines the files).

## Round 79 changes
- **Fix: Emitting with keyframes** (js/ui/fields.js): the Emitting check box did not follow its keyframes when you moved the playhead (a check box in the panel never refreshed, only number fields did), so it showed the wrong state; and clicking it where there was no keyframe (Auto key off) only previewed the change and dropped it. Now every keyed check box shows its value at the playhead, and clicking a keyed one sets a keyframe right there.
- **Actions belong to the screen** (js/rig/actions.js): a screen keeps several actions (idle, walk, jump, happy, sad…), each its own keyframes, clip times and length for *every* layer of the screen: rigs, groups, shapes, text, particles, controllers. `S.project.actions = { cur, list }` (the current one lives in the layers). Make and switch them with **Actions** in the timeline bar, or in the panel with nothing selected (**Make actions**, **New action** starts from the first pose of the current one, **From this one** copies it; rename, duplicate, reorder, delete). Undo, saving, links and screen copies carry them.
- **Exports**: Unity and Godot get one animation per screen action (Blender one FBX per action; Interactions list them as animations), as before for rig actions.
- **Older rig actions** keep working for their rig; the rig panel and the timeline-bar menu have **Move to the screen's actions** (each rig action becomes a screen action, the other layers as they are now). A rig without its own actions points to the screen's.
- **Action strips** on a rig now play the screen's actions too (that rig's part of each), so Wave-then-Hop still works without rig actions; exporting one screen action mutes the strips.
- **Hand-written projects** (js/io/project.js `prepare`): `project.actions` with tracks per layer id; the current action's tracks go into the layers, eases are filled in. Documented in AGENTS.md.
- Tutorials "Actions: more than one animation" and "Action strips" now use screen actions.

## Round 78 changes
- **Particles: Emitting on and off, with keyframes** (js/model/types/particles.js `emitOn`, `emitting`; `emitOn` is a true/false track in js/core/tracks.js): a check box at the top of the Particles section. Off: no new particles are born (the ones out finish their life). It has a keyframe diamond, so a fire can start at 1 s and stop at 3 s; the timeline lists it with the other particle values.
- **In the game engines** (js/io/engines.js tracks get `em`, Emitting frame by frame): **Godot** keys the CPUParticles2D's `emitting` (and starts it off when it begins off; RESET too). **Unity**: `ToonziParticles` has a new `emitting` field, set in the prefab and keyed in each animation (a MonoBehaviour curve); the script turns the Particle System's emission on and off from it, in the game and in the editor.

## Round 77 changes
- **Onion skin: frames and movement together** (js/ui/overlays.js `onion`): a frame-by-frame drawing that also moves (keyframes, a rig, a controller) showed only its neighbouring drawings. Now it shows both: the next and previous drawings where it is, and the ghosts of where it moves.
- **Outline for a fill** (js/tools/pen.js `partEdit('addOutline')`): with the Points tool, select a fill that has no line (a filled path, or a Fill-bucket fill) and the bar shows **Outline**: pick a color and it gets an outline (a filled path gets its own outline; a bucket fill gets an outline path on top, so the fill keeps working as a fill). Width, color and brush look are then in the bar like any line.

## Round 76 changes
- **Record motion with planted feet** (js/rig/rig.js `replant`, `plantTargets`): recording a body move (the Hips of the human skeleton, or any bone above a planted foot) left the legs straight, so the feet slid and the take looked wrong. Planted bones now hold while recording too (their values live in the take until it ends, then become keyframes with the rest). Planting now only kicks in for bones under the one you move, so dragging an arm no longer adds leg keys.
- **Onion skin for movement** (js/ui/overlays.js `motionOnion`, `onionTargets`; js/ui/timeline.js): with onion skin on, a layer that moves with keyframes, a rig (its layers) or a controller (what it drives) shows tinted ghosts a few frames before (pink) and after (green); the pose at the playhead is cut out of them so it stays clear. Settings › Onion skin › *Motion: every* (frames apart, `onionOpt.gap`, 3 by default); the timeline band and its handles work for it too. Still layers show no ghosts.

## Round 75 changes
- **Bent by: pick the bones that bend a layer** (js/rig/rig.js `bindBoneIds` with `bind.only`, `bonesNear`; js/rig/ui.js `bendBonesRow`, `bendBonesPop`): in a bending layer's Rig section, *Bent by* opens the rig's bones as a tree with check boxes. Only the checked bones move it (weights, bending, exports all follow), so a left-leg drawing ignores the right leg. *Near this layer* picks the bones running over it, + adds a bone with its children, *All* clears it.
- **Bends toward** (`bone.bend`: left, right, up, down; js/rig/rig.js `BEND`, `twoBone`, `bendNow`, `solveIK`; js/rig/ui.js `bendArrows`, `setBend`): the joint at a bone's start (a knee, an elbow) folds that way whenever the limb is solved: dragging the foot or hand (IK, two-bone chains get the exact solve) and planted feet. Set it in the bone's settings, or Shift-click a limb and right-click › Bends toward (it goes on the inner joints of the picked chain; mirrored bones get the mirrored arrow, and Mirror copies it mirrored). A green arrow marks it on the stage.
- **Human skeleton**: knees and elbows bend outward by default (shins and forearms: left on the left, right on the right). The Stick figure example has them too.

## Round 74 changes
- **Example: Stick figure** (examples/stick-figure.js, listed in examples/index.js; the same project as ai/examples/stick-figure.json): a character drawn as lines on the ready human skeleton (each part follows its bone, feet planted), with four controllers: **Look** (xy: eyes, mouth and a head tilt), **Arms** (y: a cheer up top, arms in at the bottom), **Crouch** (y: hips down with bent knees and the feet in place, worked out with the planted feet; a small stretch on top) and **Mood** (x: sad, neutral, happy mouth). A 4-second loop is keyed on the controllers: crouch, cheer, look around.
- **On top controllers add up** (js/rig/controls.js `driven`): two On top links on the same value (Arms and Crouch both turning the upper arms) now add their changes; before, the later one replaced the earlier one's.

## Round 73 changes
- **Keep other bones** (Weights bar; js/rig/rig.js `family`, `famRec`, `shareWith` in `rawWeights`): with it on, Brush, Gradient and Lasso edits trade weight only between the bone and the bones joined to it (parent and children); every other bone keeps its weights. The edit carries that family as its last item, so it replays the same later.
- **Joint weight tool** (js/rig/rig.js `jointW`, `jointSpot`, op `['j', cx, cy, r, ux, uy, partnerId, at]`; js/rig/ui.js `jointOf`, `jointOverlay`): a circle at the joint between the bone and its parent (or its child, for a top bone); drag it, size it, OK. The pair hands over smoothly across the circle and each side is all its own past it, only where those two are the nearest bones; others keep their weights.
- **Rename bones in place**: double-click a bone in the Bones list (or right-click › Rename…).
- **Bone tree…** (js/rig/ui.js `boneTree`): a window with the bone hierarchy; drag a bone onto another (or Top level), or pick its parent from a list. Bones keep their places (`setParent` + `keepAttached`).
- **Join and split bones** (js/rig/rig.js `boneChain`, `joinBones`, `splitBone`, `addToBinds`, `free`): Shift-click bones (stage or list), right-click › Join into one (a chain → its top bone, reaching the last tip; children, painted weights and followers carry over). Right-click › Split into 2–5 bones; children hang on the nearest piece, bending layers bend with the new pieces too, a mirrored bone splits on both sides.
- **Human skeleton** (js/rig/rig.js `humanBones`; Add menu, and an empty rig's Bones list): a mirrored person, 17 bones, feet planted, hips that move when dragged (`bone.grab = 'move'`).
- **Planted bones** (`bone.plant`; js/rig/rig.js `plantTargets`, `replant`, `twoBone`): while you pose the rest of a rig, a planted bone keeps its place and angle and the two bones above it bend to reach it (an exact two-bone solve that keeps the knee bending the way it already did). Bone settings › Planted; **Feet stay** in the Pose bar pauses it.

## Round 72 changes
- **Weights: switch bones from the bar** (js/rig/ui.js `bonePicker`): the bone's name in the Weights bar is a menu of every bone (children indented under their parents), with ‹ › beside it and the `,` `.` keys to step to the previous and next bone, so a whole rig's weights are quick to go over.
- **Fonts**: the font names no longer say "(Hebrew)" (js/model/types/text.js).
- **Effects while paused** (js/tools/base.js `noFxSet`, js/render/scene.js `noFxOf`, js/effects/engine.js `state`): with a drawing tool (Brush, Pen, Eraser, Fill, Points, Width…) and a layer selected, the layer was shown with no effects at all until you played, so blur and drop shadow seemed broken. Now its looks (blur, shadow, glow, outline, recolor…) always show; only the effects that move it (loops like shake and wave, and transitions) wait, so strokes still land where you draw.

## Round 71 changes
- **Controller points and values added later** (js/rig/controls.js `varying`, `filled`): a point saved before a value existed (a text outline turned on afterwards, an effect added later) used to stop that value from being driven at all, so changing outline width or color at a point did nothing. A point without a value now counts as the layer's own value there (On top: no change from the rest point), so it blends right away.
- **Values at each point**: the frame shown is a number field (1, 2, 3…), not a cut-off dropdown.
- **Effect play button** (js/ui/inspector.js `fxPlayBtn`, js/effects/engine.js `previewing`, `stopPreview`): an effect card's ▶ becomes ⏸ while the animation plays or the preview runs, and stops it.
- **Timeline: values a controller sets** (js/rig/controls.js `overrides`, js/ui/timeline.js): a yellow **!** with an explanation and a striped row on every value whose own keyframes do nothing: everything an Exact link drives, and colors, frames, switches and text on an On top link.
- **Mirror bones** (js/rig/rig.js `mirrorBones`, `mirrorName`, `withMirror`, `syncMirror`; right-click a bone on the stage, or Mirror in the bone's settings): copies a bone and the bones under it across the skeleton's middle line (`rig.mirrorX`), with its pose and keyframes mirrored; `_l` ↔ `_r`, `.L` ↔ `.R`, `Left` ↔ `Right` swap in the names. The pair is linked (`bone.mirror`): adjusting one in the Bones tool or posing it (turn, move, scale, bend, segments, IK, the panel's pose fields) does the mirrored same to the other. **Mirror posing** in the Pose bar pauses that; *Unlink the mirror* ends it. A new right-click menu for bones: mirror, select its mirror, reset pose, delete.
- **Smooth bend**: tried two smoother weightings (falloff measured from the bone instead of the point, and gentler falloffs); neither was clearly better (folds at inner corners, or shapes drifting off the bones), so the bend is unchanged. Raising **Softness** is the way to a rounder bend.

## Round 70 changes
- **Controller points: values you can see, edit and really remove** (js/rig/ui.js `pointsTable`, `dropValue`): *Values at each point* in the Controls section is a table, one row per value and one column per point (in the controller's order). Edit any stored number, color, on/off or frame in place; the eye pauses a value (`L.ignore`, as before), the bin removes it from every point. The × on a *Drives:* chip now removes too (it used to only pause). A removed value goes in `L.cut`, so points saved later leave it out (js/rig/controls.js `savePose`); *Bring back a removed value…* restores it. A point missing a value shows **+** to fill it from the layer. *Show all values* lists the ones that are the same everywhere.
- **Smooth bend** (js/rig/rig.js `dqPoint`, `smoothBend`; bind panel): bending layers blend the bones' turns as 2D dual quaternions instead of averaging matrices, so a bent part stays round and full instead of pinching or going lumpy. On by default (`bind.dq`), off in Game Engine projects (Unity and Godot skin linearly). Bones that stretch or squash fall back to the old blend.
- **Fill on a Simple curve** (js/render/strokes.js `drawPath`): an unfilled path was drawn filled in the silhouette Fill looks at, so clicking inside a closed simple curve said "That is a line". Now it fills.
- **Logo**: the menu button icon is 10% smaller (27 px).
- **README**: the AI section is two lines.

## Round 69 changes
- **Logo menu**: 10% smaller (a `small` class that its submenus share; js/ui/menu.js `open(…, opt)`, passed through js/ui/docslink.js), and without Record voice (it stays in the tool bar) and Screen/Project settings (the panel, the Screens bar, or right-click the stage).
- **Screens bar when a screen is picked**: clicking a screen's name shows the Screens tool's bar (the screens, Add a screen, templates, Fit all, Settings, Duplicate, Delete), now with the screen's **size** (a list of sizes, or width × height), **background color** and **Group**, in both places.
- **Pixel art tutorial** (tutorials/lessons/pixel-art.js, group 3 Drawing): a pixel art screen, the Pixel brush, Fill, a halftone or dithered gradient sky you keep editing, and tips on frames, To vector and game engines. In the docs (Tutorials list, Pixel art section).
- **Export folder for Unity and Godot** (js/io/gamelink.js `folder`, Folder in the export dialog): a sub folder such as `Art/Characters` (Unity: inside Assets, also inside the .unitypackage; Godot: inside the project, when writing into it). Kept with the project (`S.doc.gameFolder`); missing folders are made.
- **Groups** (a screen's `group`, picked in the Screens bar; js/model/screens.js `groupsOf`): screens of one group export to Unity as one prefab with its own Animator Controller, and to Godot as one scene with its own AnimationPlayer, all in one export under `<project>/<group>/` (js/io/unity.js `buildGroups`, js/io/godot.js `buildGroups`). Every screen and rig action stays its own animation. The board shows the group as a green tag; the export dialog lists the groups.
- **Unity: the Animator Controller is updated, not replaced** (js/io/unity.js `mergeController`, used by gamelink when writing into the project): your parameters, layers, transitions and extra states stay; states for new animations are added, the states of animations the export no longer makes (found by their clip's guid, read from the old .meta files) are removed with the transitions into them, and the default state is fixed if it was one of them.

