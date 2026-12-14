# Toonzi 2D for AI assistants

You are an AI (Claude, ChatGPT, Gemini, Copilot, a coding agent…) and someone asked you to **make an animation with Toonzi 2D**. This file is everything you need: how to run or copy the app, how to write an animation it opens, how to check it, how to hand it back so the person can keep editing, and rules for choosing the right tool (groups, rigs, controllers, pixel art, frame by frame…).

- Editor (public): https://idont12.github.io/toonzi-2d/
- Docs for people: https://idont12.github.io/toonzi-2d/docs/
- Code: https://github.com/idont12/toonzi-2d (plain HTML/CSS/JS, no build step)

## The deal in one minute

1. Plan the animation (see [Rules for making an animation](#rules-for-making-an-animation)).
2. Write it as one JSON file (the [project format](#the-project-format)). Leave out anything you don't need: the editor fills ids and defaults.
3. Check it: `node tools/toonzi.mjs check my.json` (needs only Node 18+).
4. Look at it: `node tools/toonzi.mjs preview my.json` writes a PNG strip of five moments (needs Playwright). Fix what looks wrong.
5. **Give the person the editor with the animation in it** (in a chat that shows pages, like Claude's artifacts, best right in the chat: see [Inside a chat window](#inside-a-chat-window-no-long-links)):
   - a link: `node tools/toonzi.mjs link my.json` → `https://idont12.github.io/toonzi-2d/#project=…` (the whole project is packed into the link, nothing is uploaded), and/or
   - a file: `node tools/toonzi.mjs editor my.json` → `my-editor.html`, the full editor in one page that works offline.
   Also give them `my.json` (Logo menu › Open project in the editor).
6. The person plays it, changes things in the editor, and asks you for more. They send you back **Logo menu › Copy a link to this animation** (or a saved `.json`). Read it with `node tools/toonzi.mjs unlink "<link>" my.json`, change it, and send a new link. Never throw away their edits: start from what they sent.

No Node or shell? You can still write the JSON (steps 2 and 5). Tell the person to open https://idont12.github.io/toonzi-2d/, then Logo menu › Open project, and pick the file. If you can't make files either, give the JSON in a code block and tell them to save it as `animation.json`.

## Inside a chat window (no long links)

Links carry the whole project, so a big one gets long. Instead, put the editor in the chat (or any page) and talk to it with messages: you send the animation in, and you hear every change the person makes. The editor's side is `js/io/bridge.js`.

**In Claude (artifacts).** Make the editor page and publish it as an artifact with the `db` capability:

1. `node tools/toonzi.mjs editor my.json editor.html` (the whole editor in one page, with your animation).
2. Publish `editor.html` as an artifact with `capabilities: { db: {} }`. The person edits right there in the chat.
3. Every change the person makes is saved (a moment later) in the artifact's database, document `toonzi/state`:
   `{ rev, by: "editor", at, name, json: "<the project as JSON text>" }`. Read it (collection `toonzi`, document `state`) whenever the person asks for more, and start from it: it is their latest version. A big project comes packed instead: `z` (or `parts: n` with the pieces in `toonzi/state/parts/p0…`, joined in order): save `z` to a file and run `node tools/toonzi.mjs unlink z.txt my.json`.
4. To change the animation while the page is open, write the document yourself: `{ "by": "ai", "rev": <a bigger number than the last, e.g. the time in ms>, "project": { …the whole project… } }`. Every open copy of the page loads it at once. The person's previous version stays in their Recent projects.

**Anywhere else (another chat app, your site, a tool): a host page.** `node tools/toonzi.mjs host my.json [out.html] [--base URL] [--inline]` makes a page with the editor in a frame. It sends the animation in by message, keeps the person's latest version (in their browser), and has **Copy for AI** (the person pastes it back to you) and **Save .json**. `--inline` puts the editor inside the page instead of loading the public site (for places that block frames from other sites).

Your own page can do the same with a few lines (every message is `{ toonzi: 1, type, … }`):

```js
const ed = document.querySelector('iframe');            // src="https://idont12.github.io/toonzi-2d/?embed"
addEventListener('message', e => {
  if (e.source !== ed.contentWindow || !e.data || e.data.toonzi !== 1) return;
  if (e.data.type === 'ready') ed.contentWindow.postMessage({ toonzi: 1, type: 'open', project }, '*');
  if (e.data.type === 'changed') save(e.data.project);   // the person changed something: the whole project
});
// also: { type: 'get', id } → { type: 'project', id, project }; { type: 'link', id } → { type: 'link', id, link };
// { type: 'time', t }, { type: 'play' }, { type: 'pause' }, { type: 'watch', on: false } (stop the changed messages)
```

## Run or copy the app yourself

On a phone or a drawing tablet the editor opens in its **touch studio** (tools on the stage, frames below, gestures like Procreate); add `?touch=1` to try it on a computer, `?touch=0` to turn it off. The person can also install it as a desktop app: Logo menu › Desktop app (Chrome, Edge show their own install box; it is the web app in its own window, nothing to download).

The app is static files. Anything that serves a folder works:

```sh
git clone https://github.com/idont12/toonzi-2d.git && cd toonzi-2d
node tools/toonzi.mjs serve 8080        # or: python3 -m http.server 8080
# open http://localhost:8080/            (add ?nostart to skip the start dialogs)
```

- Your own public copy: fork the repo on GitHub, then Settings › Pages › Deploy from branch `main`, folder `/`. Make links for your copy with `node tools/toonzi.mjs link my.json --base https://<you>.github.io/toonzi-2d/`.
- Open a project from your server: `http://localhost:8080/?open=animations/my.json` (any URL the page can fetch).
- Drive the editor from a script (Playwright, Puppeteer): wait for `window.SB && SB.ready`, then
  `await SB.project.openData(SB.project.prepare(json))` opens a project, `await SB.project.pack()` returns the current one as JSON,
  `await SB.project.link()` returns a link to it, `SB.state.time = 1.5; SB.bump()` moves the playhead.
  The editor's own source is the reference for anything not listed here (`js/` — every file starts with a comment that explains it).

## The project format

```jsonc
{
  "app": "toonzi",                      // optional
  "name": "Robot says hi",
  "project": {                          // the screen
    "w": 1280, "h": 720,                // size in px (1920×1080 by default)
    "fps": 24, "duration": 4,           // frames a second (1–240), length in seconds
    "bg": "#E8F4FF",                    // background color
    "target": "video",                  // what it's for: "video" (default), "web" (interactive), "game", "blender"
    "pixel": { "on": true, "w": 160 }   // optional: a pixel art screen 160 pixels across (at most the screen's width; a 16×16 screen with w 16 is 16×16 pixels)
  },
  "objects": [ /* layers, FRONT FIRST: the first one is drawn on top */ ]
}
```

Global colors (a named palette for the whole project; in the editor, changing one changes every place that uses that exact color, on every screen): top-level `"doc": { "colors": [{ "id": "gc1", "name": "Brand pink", "c": "#FF4F8B" }] }`. Use the same hex in the layers.

Several animations of the same layers (idle, walk, jump…): give the screen **actions**. Each one has its own keyframes for every layer; the layers' own `tracks` are the current action, the others list theirs by layer id:
`"project": { …, "actions": { "cur": "idle", "list": [{ "id": "idle", "name": "Idle", "dur": 2 }, { "id": "jump", "name": "Jump", "dur": 1.2, "tracks": { "<layer id>": { "y": [ … ] } } }] } }` (a layer without tracks in an action stands still there). Drawing and Pixel art layers keep their own drawings per action: the current action's are the layer's `frames`, the others list theirs in `"frames": { "<layer id>": [ … ] }` (and `"fplay": { "<layer id>": ["library", 8] }`); leave them out and each action starts with a copy of the layer's frames. The first action of the screen, `"main": true`, is its Main timeline (the editor names it that and lets you go back to it). Each action exports as its own animation to Unity, Godot and Blender.

More than one screen (for example screens of different characters, or animations with different layers; each one becomes its own animation in Unity and Godot): use `"screens": [{ "name": "Idle", "proj": {…}, "objects": […] }, { "name": "Walk", … }]` instead of `project` and `objects`.

### Every layer

| field | meaning |
|---|---|
| `type` | `shape`, `text`, `draw`, `pixels`, `particles`, `group`, `rig`, `null` (a controller), `warp` (a warp grid), `persp` (a perspective grid), `image` |
| `id` | needed only when something refers to it (bones, controllers, constraints). Short and unique: `"head"`. |
| `name` | what the person sees in the layer list. Always give a clear one. |
| `x`, `y` | where it sits, in its parent's space (the stage for top layers, the group for children). Shapes and text are centered there. |
| `scale`, `scx`, `scy` | size (1 = 100%); `scx`/`scy` stretch one way |
| `rot` | turn in degrees, clockwise |
| `opacity` | 0 to 1 |
| `ax`, `ay` | the pivot (anchor), offset from the center in the layer's own space. A swinging arm: pivot at the shoulder end. |
| `start`, `dur` | when it appears and for how long (seconds). Default: from 0 to the end of the screen or group. |
| `hidden` | `true` hides it |
| `pxSmooth`, `refOnly` | on a pixel art screen: `pxSmooth` draws the layer smooth, not pixelated (a reference picture); `refOnly` leaves it out of every export |
| `vis` | shown (true by default); key it (`"tracks": { "vis": [{ "t": 0, "v": true, "e": "hold" }, { "t": 1, "v": false }] }`) to make a layer appear and disappear (each action keeps its own keys; Unity and Godot get it as on/off) |
| `tracks` | keyframes, see below |
| `effects` | see [Effects](#effects) |

### Keyframes (`tracks`)

`"tracks": { "<property>": [ { "t": 0, "v": 100, "e": "easeOut" }, { "t": 1, "v": 300 } ] }`

- `t`: seconds **from the layer's start**. `v`: the value. `e`: how it moves from this key to the next:
  `smooth` (default), `linear`, `easeIn` (speeds up), `easeOut` (slows down), `back` (overshoots), `bounce`, `elastic`, `hold` (jumps), `spline` (curved motion path through x/y keys).
- Any number property can be keyed: `x`, `y`, `scale`, `scx`, `scy`, `rot`, `opacity`, `ax`, `ay`, and type properties such as `w`, `h`, `radius`, `fontSize`, `strokeW`. Colors too: `fill`, `stroke`, `color`, `color2`, `bg`.
- Drawing frames: `frame` (the frame number, use `hold`).
- Bones: `bone:<boneId>` (extra angle in degrees), `bonex:`/`boney:` (move), `bonesx:`/`bonesy:` (scale), `bonebend:` (curl a segmented bone).
- Effect amounts: `fx:<effectId>:<param>` (give the effect an `id`). An animated (loop) effect also has `fx:<id>:play` (a boolean): key it off to freeze the animation where it is, on to start it again.

### Layer types

**shape**: `shape` = `rect`, `round` (rounded box, `radius`), `ellipse`, `triangle`, `star`, `arrow`, `bubble` (speech bubble), `line`; `w`, `h`; `fill`, `fillOn` (false = no fill); `stroke`, `strokeW` (outline width, 0 = none).

**text**: `text` (use `\n` for new lines), `font` = `lexend` (clean, default), `hand`, `comic`, `serif`, `mono`, `rubik`, `heebo`, `assistant`, `secular`, `varela`; `fontSize`, `color`, `bold`, `talign` (`left`/`center`/`right`), `outline` + `outlineColor`, `bgOn` + `bg` (a box behind it). A text box (lines break to fit, like Figma): `boxW` (and `boxH`, its height; text starts at the top), usually with `talign: "left"`. Key the words with `"tracks": { "text": [{ "t": 0, "v": "Ready" }, { "t": 1, "v": "Go!" }] }` (they switch at each key). A counting number: `"count": true`, `{n}` in `text` where it goes (`"Score: {n}"`), key `num` (`"tracks": { "num": [{ "t": 0, "v": 0, "e": "easeOut" }, { "t": 2, "v": 1500 }] }`), `dec` (decimals), `sep: false` (no thousands separators).

**draw**: a drawing layer; its `frames` hold strokes. Points are in the layer's own space, (0, 0) is the layer's `x`, `y`.
- brush line: `{ "c": "#24213F", "s": 6, "pts": [x0, y0, x1, y1, …] }` (`s` = width)
- filled path: `{ "b": 1, "subs": [{ "p": [x0, y0, c1x, c1y, c2x, c2y, x1, y1, …], "cl": true }], "c": "#24213F", "s": 3, "fc": "#FFD84D" }` — a start point, then one cubic curve per (control 1, control 2, end) triple; `cl` closes it; `fc` fill color, `s: 0` for no outline. A straight segment: put the controls on the line's ends.
- morph between two frames (drawings, shapes, pixel art): give the first Frame key `"morph": "smooth"` (any ease): the lines, fills and gradients blend into the next key's frame (pixel art: square by square).
- several frames: `"frames": [{ "strokes": […] }, { "strokes": […] }]` and either `"play": "loop"` with `"fps": 8` (cycles by itself: flicker, fire, a walk drawn by hand) or `"play": "library"` and key `frame` with `hold` (pick each frame: blinks, mouth shapes, poses).

**pixels**: pixel art (right-click › Convert to vector drawing turns it into editable shapes, one per color). `cs` = size of one pixel in px; `frames[i].px` = `{ "col,row": "#color" }` (cells from the layer's position, right and down). `play`/`fps` as for drawings. Best on a pixel art screen (`project.pixel`). A pixel gradient (Normal, Dithering or Halftone) is easiest made in the editor with the Gradient tool; it stays editable there. A crisp shape on a pixel art screen: a `shape` layer with `"pxArt": true` is drawn square by square on the screen's pixels (its `strokeW` is the outline width, along the inside of the edge), and stays editable; or list the cells of a `pixels` layer yourself.

**particles**: emitters (fire, smoke, snow, rain, confetti, sparkles, bubbles, magic). Main settings: `emit` (`stream` or `burst`), `rate` (a second) or `count` (a burst), `life` (seconds), `ptSpeed`, `ptDir` (degrees, -90 = up), `ptSpread` (degrees), `ptGravity`, `sizeMin`, `sizeMax`, `sizeEnd` (size at the end, × start), `color`, `color2`, `colorMode` (`life` = fades from color to color2, `random`), `fade`, `ptGlow`, `ptShape` (`circle`, `soft`, `square`, `star`, `spark`, `ring`), `ptArea` (where they are born: `point`, `line`, `circle` (inside), `ring` (its edge), `box`), `area` (its length or width), `areaH` (a box's height), `spin`, `seed`, `ptSpace` (`local`: they move with the layer, the default; `world`: each one flies on from where the layer was when it was born, so a moving emitter leaves a trail). `emitOn` (true by default) starts and stops them: key it (`"tracks": { "emitOn": [{ "t": 0, "v": true }, { "t": 2, "v": false }] }`) and no new particles come out while it is false; Unity and Godot exports key it too.

**group**: `children` (front first, in the group's space). Move, scale, turn and fade the whole thing. `"seq": true` makes it a shot with its own clock (its children's times start at the group's start).

**rig** (bones): `bones: [{ "id": "spine", "name": "Spine", "x": 0, "y": 60, "len": 140, "ang": -90 }, { "id": "neck", "parent": "spine", "len": 60, "ang": 0 }]`
- a root bone (no `parent`) has `x`, `y` in the rig's space; a child starts at its parent's tip; `ang` is the rest angle in degrees, relative to the parent (0 = right, 90 = down, -90 = up for a root).
- `segs: 6` makes a bendy bone (tails, spines, rubber arms; key `bonebend:<id>`).
- layers attach to bones with `"bind": { "rig": "<rig id>", "mode": "follow", "bone": "<bone id>" }` (moves with that bone, best for rigid parts) or `"mode": "deform"` (bends with all the bones, for a drawing, shape, picture or pixel art that should stretch at the joints). The editor works out the attachment from where things are at time 0, so place each layer where it belongs in the rest pose. A deforming bind bends round and full (`"dq": false` in `bind` for the plain linear blend that game engines use).
- a person: start from the editor's ready skeleton (Add › Human skeleton) or write the same idea: `"plant": true` on the feet keeps them where they are while the body moves (the two bones above bend), `"grab": "move"` on the hips makes dragging them move them.
- `"bend": "left" | "right" | "up" | "down"` on a shin or forearm: the knee or elbow (the joint at that bone's start) always folds that way when the limb is solved (IK, planted feet). In a deforming bind, `"only": ["<bone id>", …]` limits which bones bend that layer (a leg drawing: only its leg).
- symmetric limbs: `"mirror": "<other bone id>"` on both bones of a pair (`Arm_L` / `Arm_R`) poses them together in the editor (right-click a bone › Mirror makes the copy for you).
- animate the bones, not the layers: `"tracks": { "bone:arm": [ … ] }` on the rig.

**null** (a controller): a handle that drives other layers. `ctype`: `x` (left–right), `y` (up–down), `xy` (box), `free`; `rw`, `rh`: half the width and height it moves in. Layers it drives get
`"drv": [{ "ctrl": "<controller id>", "space": "local", "states": [{ "slot": "left", "p": { "rot": -20 } }, { "slot": "center", "p": { "rot": 0 } }, { "slot": "right", "p": { "rot": 20 } }] }]`
— the layer's values at each spot (`left`, `center`, `right`, `top`, `bottom`); in between they blend. `space: "local"` adds the change on top of the layer's own animation. Leave a value out of every state to stop driving it (`"ignore": ["x"]` pauses it, `"cut": ["x"]` keeps it out of points saved later). Key the controller's `x`/`y` to animate everything it drives at once.
- A **timeline controller** (`ctype` `x` or `y`, `"tlDur": 1`): the layers it drives keep keyframes for it, played as the knob goes from one end (0 %) to the other (100 %), on top of their own animation: `"drv": [{ "ctrl": "<controller id>", "tl": true, "states": [], "tracks": { "rot": [{ "t": 0, "v": 0 }, { "t": 1, "v": 30 }] } }]` (times from 0 to `tlDur`). Good for a complex move (a wave, a jump with squash) that one slider runs; in the editor, right-click the stage › New timeline controller, then its panel › Timeline › Edit its timeline. A box (`ctype` `xy`, `"tlDurY": 1`) has a second timeline, up–down: its keys go in the link's `"tracksY"` (top = 0 %); the two add up.

**image**: pictures need their file packed in the project (`media`); prefer drawing with shapes, paths or pixels. If the person gives you pictures, tell them to drop the files on the stage in the editor.

**warp** (a warp grid, like Moho's Smart Warp): a grid that bends the layers attached to it. `cols`, `rows` (cells), `w`, `h` (its size, centered on `x`, `y`); key `warp`: the points' offsets `[dx0, dy0, dx1, dy1, …]` row by row ((cols+1) × (rows+1) points, in the grid's space), e.g. `"tracks": { "warp": [{ "t": 0, "v": [0, 0, …] }, { "t": 1, "v": [0, -30, …] }] }`. Attach a layer with `"warp": "<grid id>"` (drawings, shapes, text, pictures, pixel art); `"warpAmt": 0.3` makes it follow only 30 % of the bend (depth: less for layers further back). `"bend"`: `smooth` (the default: curves through the points), `straight` (each cell bilinear, its edges straight) or `perspective` (the four corners tilt it like a card seen at an angle; a 1×1 grid is a pure perspective warp). A controller can drive it: give its states `"p": { "warp": [ … ] }`. A **sphere warp** is the same layer with `"mode": "sphere"`: the attached layers sit on a ball (size `w`, `h`) and turn with it, as if drawn on it; key or drive `turnX` (left–right) and `turnY` (up–down), degrees from -89 to 89 (a head turning: attach the face's features, not the head's outline). Points of an attached drawing are stored unbent (the bend is applied on top), so write them as they look with the grid straight or the sphere facing front. Good for squash, a head turn or a smile across many layers at once; in Unity and Godot attached layers go frame by frame.

**persp** (a perspective grid, a guide that is also artwork): `pmode` 1, 2 or 3 vanishing points; `pstyle` `rays` (lines from each point) or `floor` (a tiled ground below the horizon); `w`, `h` (the area it fills, centered on `x`, `y`); `hy` the horizon (in its own space); `vp1x`, `vp2x` the points on the horizon, `vp3x`, `vp3y` the third; `pn` lines per point, `pc` color, `pw` width, `phor` the horizon line. Key `hy` and the points to move the camera. Hide it (or `refOnly`) to keep it out of the video.

Physics: `"phys": { "mode": "dynamic" }` (a body: falls, bounces; `vx`, `vy` throw it, `weight` scales gravity, `bounce` 0–1, `mass` how hard it is to push), `"mode": "static"` (a surface others land on), `"mode": "push"` (a pushable: still until a body hits it, then it moves like one; `"fall": false` = no gravity once pushed). Bodies bump into each other and push pushables (`"bodies": false` lets a body pass through them).

Constraints (`"cons": [{ "type": "follow" | "lookat" | "track" | "copyPos" | "copyRot" | "copyScale", "target": "<layer id>" }]`), masks (a child of a group with `"isMask": "in"` shows the rest of the group only inside its shape, `"out"` only outside), physics and interactions (click, hover, follow the mouse) are easier to set up in the editor; see the docs, or `js/playground.js` for interactions built in code.

### Effects

`"effects": [{ "type": "popIn", "dur": 0.5 }, { "type": "outline", "color": "#FFFFFF", "size": 8 }]`

- comes in: `fadeIn`, `popIn`, `slideIn` (`dir`), `zoomIn`, `wipeIn`, `blurIn`, `spinIn`, `drawIn` (draws the lines on; `"way": "rev"` from their end), `typewriter` (text)
- goes out (at the layer's end): `fadeOut`, `popOut`, `slideOut`, `zoomOut`, `wipeOut`, `blurOut`, `spinOut`, `drawOut` (`"way": "rev"`: from the start), `breakOut`
- loops: `shake`, `boil` (hand-drawn wiggle), `wave` (`angle`: 0 sways sideways, 90 up and down), `wobble`, `float`, `pulse`, `jelly`, `spin`, `swing`, `blink`, `rainbow`, `dashFlow`, `drawLoop` (`amt`, `speed`: 1 = normal)
- looks: `glow` (`amt`, `color`), `blur`, `dirBlur`, `grayscale`, `shadow` (`color`, `opacity` 0–100, `angle`, `distance`, `blur`), `outline` (`color`, `size`), `innerShadow`, `recolor`, `duplicate` (`pattern`: `grid` (`cols`, `rows`, `dx`, `dy`), `circle` (`count`, `radius`, `start`, `arc`), `spiral` (`count`, `radius`, `radius2`, `turns`), `path` (`count`, `path`: a drawing or shape layer's id), `line` (`count`, to `end`); `orient: "yes"` turns copies with the pattern; `scaleEnd`, `fadeEnd` (%), `rotEnd` (°) for the last copy, or `end`: a layer id whose size, turn, opacity, colors and effects the copies blend into)

## Rules for making an animation

Think like an animator, then pick the simplest tool that does the job. Things the person will want to change later should be easy to find and change.

**Before you start**
- Ask yourself (or the person, if it really matters) what it's for: a video or GIF, a web page, a game (Unity / Godot), Blender. Set `project.target` to match. For a game, keep to what engines can carry (moves, turns, scales, fades, bones, frames); everything else is drawn frame by frame there.
- Screen size: 1920×1080 or 1280×720 for video, 1080×1080 square, 1080×1920 vertical (phone). Keep it short: 2–8 seconds, loops are welcome (the last pose = the first).
- `fps` 24 for smooth motion, 12 for a hand-drawn or pixel feel.

**Layers and names**
- Front first in `objects`. Name every layer the way the person would say it ("Left arm", not "shape 7"). Give ids only to what others refer to.
- One idea per layer. A thing with parts that move together (a character, a car with wheels, a logo with a shine) goes in a **group**: you move the group, the parts keep their own small motions.

**Pick the tool**
| You need | Use |
|---|---|
| things that slide, grow, turn, fade | keyframes on a shape, text or group |
| a character or creature with joints (arms, legs, head, tail) | a **rig**: bones, parts attached with `follow` (rigid) or `deform` (bends), keys on the bones |
| one handle that sets many things at once (a face that looks around, a mouth that opens, a "happy ↔ sad" slider) | a **controller** (`null`) with `drv` states |
| shapes that change in ways a transform can't (a splash, smoke puffs, a flame, mouth shapes, blinks) | **frames** on a drawing layer (frame by frame) |
| a soft bend or morph of several layers together (squash, a head turning a little, cheeks puffing) without redrawing | a **warp grid** (`warp`) with the layers attached, keyed or driven by a controller |
| lots of small moving bits (sparks, snow, rain, confetti, fire, bubbles) | **particles** |
| a retro, blocky look | a **pixel art** screen (`project.pixel`) with `pixels` layers; 12 fps; moves in whole pixels feel right |
| a title that pops in, a label that types out | text with an in effect (`popIn`, `typewriter`) |
| a scene cut, a second camera | a shot (group with `seq`) or another screen |
| a mouth or anything that should move with a voice or music | draw the mouth shapes as frames (Hold), in the order Rest, M B P, A I, E, O, U, F V, L, C D G K S T, and give the layer `"mouth": { "0": "rest", "1": "MBP", "2": "AI", "3": "E", "4": "O", "5": "U", "6": "FV", "7": "L", "8": "etc" }` (or copy the mouth from `ai/examples/cartoon-mouth.json`); then the person uses **Lip sync** in the editor on the voice. For a controller that moves with sound, **Move with sound** (one way: quiet → loud; both ways: low ← rest → high, for pitch or stereo). Both make keyframes from the sound |
| the same character or scene doing different things (idle, walk, jump; happy, sad) | **actions** on the screen (`project.actions`): one set of layers, one set of keyframes per action |

**When to split into separate frames (frame by frame)**
- The outline itself changes (squash that isn't just a stretch, a mouth, a blink, hands, liquids, fire): frames.
- The thing only moves, turns or stretches: keyframes, not frames. It's smoother and far easier to edit.
- Mix them: a rig or keyframes for the body, frames for the face (a `draw` layer with `play: "library"` and `frame` keys).
- Hand-drawn loops: 2–4 frames at 8–12 fps (`play: "loop"`). A blink: open → closed for 2–3 frames → open.

**Motion that feels alive**
- Never linear unless it's a machine: `easeOut` into a stop, `easeIn` out of a rest, `back` for a little overshoot, `bounce` for landings.
- Anticipation (a small move the other way first), follow-through (parts that keep going a bit after the main move: a tail, hair, an antenna), overlap (parts start and stop at slightly different times).
- Squash and stretch on landings: `scy` down and `scx` up for a few frames, keep the volume about the same.
- Hold poses for a beat (at least 0.2 s) so they read. Stagger groups of things by 0.05–0.15 s.
- Leave some space around the action; keep text big and readable (at least 1/20 of the screen height).

**For game engines** (Unity, Godot): prefer rigs and keyframes; avoid blend modes. Physics can go as keyframes or as the engine's own physics (the person picks in Export › Physics). Warp grids go frame by frame. Looks effects (outline, glow, shadow, blur) work but are marked "not recommended": a look that never changes is drawn onto the layer's sprite (it keeps its bones and controllers); one that changes makes the layer frame by frame (bigger files, no rig in the engine). Controllers in a game can only drive position, rotation, scale, opacity, the frame shown and shown/hidden (not colors, sizes, text or effect settings), and two controllers should not drive the same value of one layer (the editor's Game check lists both). For an exact copy without rigs, the export has *Frame by frame (no rig, no colliders)*. Put each animation (idle, walk, jump) in its own action of the screen (or on its own screen with the same layer names). Several characters in one project: give their screens a `"group"` (in `"screens": [{ "name": "Idle", "group": "Hero", … }]`); each group exports as its own prefab or scene with its own animations.

**Hand it over**
- Run `check` and `preview`, look at the pictures, fix overlaps, things off screen, text cut off.
- Send the link and/or the editor file, plus the JSON. Say in a sentence what's in it and what the person can tweak (for example: "drag the Look controller to make the robot look around").

## Examples

Complete projects that open as they are (check them with `node tools/toonzi.mjs check ai/examples/<file>`):

- `ai/examples/bouncing-ball.json`: keyframes with eases, squash and stretch, a shadow
- `ai/examples/robot-wave.json`: a group, a rig with bones, parts following bones, a controller that turns the face, drawing frames for blinks, particles, a text effect
- `ai/examples/pixel-walk.json`: a pixel art screen with a two-frame walk cycle
- `ai/examples/cartoon-mouth.json`: a cartoon mouth with the nine Lip sync shapes as drawing frames (paths with fills), named and mapped (`mouth`)
- `ai/examples/gem-hop.json`: a side-scrolling game loop: one **World** controller (`null`) moves every background group at its own speed (parallax ×0.25 to ×1.5, `drv`), a rigged mascot hopping with squash and stretch and a Look controller for its eyes, gems that vanish when picked (`vis` keys) with sparkles, a warp grid swaying the grass, fireflies and stars (particles), and a HUD on top
- `ai/examples/stick-figure.json`: a stick figure on the ready human skeleton (layers following bones, planted feet) with four controllers (Look, Arms, Crouch, Mood) keyed into a little loop: the quickest start for any character

## The command line (`tools/toonzi.mjs`)

```
node tools/toonzi.mjs check   my.json                  errors and tips
node tools/toonzi.mjs link    my.json [--base URL]     a link to the editor with the animation in it
node tools/toonzi.mjs editor  my.json [out.html]       a self-contained editor page with it (offline; as a Claude artifact with db it syncs)
node tools/toonzi.mjs host    my.json [out.html] [--base URL] [--inline]   a page with the editor in a frame that hears every change
node tools/toonzi.mjs preview my.json [out.png] [--at 0,1,2] [--width 360]
node tools/toonzi.mjs unlink  "<link>" [out.json]      the project inside a link, a packed z (or a file holding one)
node tools/toonzi.mjs serve   [port]                   run the editor from this folder
```

Very long links (a project with pictures, over ~60 kB) can be cut by chat apps; use the editor in the chat instead ([Inside a chat window](#inside-a-chat-window-no-long-links)), or send the editor file or the JSON.
