# Broadcast toolkit and 3D board

Overlays, piece effects and a real 3D board for streamed and televised chess.
All of it is opt-in: a board that never imports these entries ships none of it.

- `chessiro-canvas/broadcast`: zones, tactics, analysis overlays, piece
  effects and a CSS-only 3D stage. No dependencies.
- `chessiro-canvas/3d`: a WebGL board with Staunton pieces. Needs `three` as
  an optional peer dependency.

Types for everything below come from the main entry
(`import type { ZoneOptions } from 'chessiro-canvas'`).

---

## Contents

- [What changed vs `main`](#what-changed-vs-main)
- [Enabling it](#enabling-it)
- [Art direction](#art-direction)
- [Zones](#zones)
- [Tactics](#tactics)
- [Analysis](#analysis)
- [Piece moves and capture effects](#piece-moves-and-capture-effects)
- [CSS 3D stage](#css-3d-stage)
- [WebGL 3D board](#webgl-3d-board)
- [Script steps (`playCinematic`)](#script-steps-playcinematic)
- [Lifetimes, clearing and reduced motion](#lifetimes-clearing-and-reduced-motion)
- [Bundle size](#bundle-size)
- [3D asset licence](#3d-asset-licence)
- [Text and curved strokes](#text-and-curved-strokes)
- [Showreel](#showreel)
- [Known limitations](#known-limitations)

---

## What changed vs `main`

- **New entry `chessiro-canvas/broadcast`** (`src/broadcast/**`). It adds
  `ref.broadcast` with four families:
  - zones: 7 effects;
  - tactics: 11 effects plus a pure `detectTactics` finder;
  - analysis: 7 effects plus the museum showcase;
  - CSS 3D: `pillars`, `elevate` and the `camera.stage3d / flat / orbit / flip3d` stage.

  Each effect also has a matching `playCinematic` step.
- **New entry `chessiro-canvas/3d`** (`src/three/**`). It adds `ref.three`:
  - a WebGL board that crossfades in from the 2D board pixel for pixel, then cranes into perspective;
  - Staunton pieces, lit, with shadows;
  - 3D moves (glide, lift, slam, meteor) and captures (topple, blast, fade);
  - orbit and focus shots;
  - a clean return to 2D.

  While 3D is up, `cinematicMove` and script `move` steps play in 3D.
- **New move choreography in the main entry.**
  - Six styles: `quiet`, `sacrifice`, `charge`, `rookLift`, `thunder` and `ram`.
  - Five capture effects through `captureEffect`: `blast`, `shatter`, `topple`, `knockback` and `dissolve`.
  - `captureSquare` handles en passant.
  - `castleSwap({ style: 'vault' })` adds a vaulting castle.
- **No graphics.** The first version's lower thirds, scorebug, eval swing,
  title cards, time-pressure vignette, rewind and glitch are all removed. The
  board, its pieces, light and matter tell the story.
- **New look.** The cyan/teal HUD language is gone. The new look is "premium
  physical" (see [Art direction](#art-direction)).
- **Demo.** A Broadcast studio with groups Showreel, HUD zones, Tactics,
  Analysis and 3D, plus a "Piece choreography" panel in the Cinematics studio.
- **Tests.** `npm run test:broadcast` runs these suites:
  - `test-broadcast-optin`
  - `test-broadcast-zones`
  - `test-broadcast-analysis`
  - `test-broadcast-3d`
  - `test-broadcast-fx`
  - `test-broadcast-tactics`

  `npm test` runs them after the core suites.

## Enabling it

```ts
// once, at app startup
import { enableBroadcast } from 'chessiro-canvas/broadcast';
import { enable3d } from 'chessiro-canvas/3d'; // only if you want the WebGL board

enableBroadcast();
enable3d();
```

```bash
npm i three   # only for chessiro-canvas/3d (peer dependency, >= 0.160)
```

- Before `enableBroadcast()`, reading `ref.broadcast` (or calling
  `camera.stage3d`) throws an error that names the fix. The same goes for
  `ref.three` before `enable3d()`.
- Both entries can be code-split:
  `import('chessiro-canvas/broadcast').then((m) => m.enableBroadcast())`.
- `enable3d({ model })` swaps the piece model. The default is the bundled
  Staunton set at `STAUNTON_MODEL_URL`, emitted by your bundler through
  `new URL(…, import.meta.url)`. If your bundler doesn't emit it (for
  example, Vite's dependency pre-bundling), import the file yourself:

  ```ts
  import stauntonUrl from 'chessiro-canvas/assets/3d/staunton.glb?url';
  enable3d({ model: stauntonUrl });
  ```

- Other exports from `chessiro-canvas/3d`:
  - `is3dEnabled()`
  - `supports3d()`: does this browser have WebGL?
  - `STAUNTON_MODEL_URL`
- Other exports from `chessiro-canvas/broadcast`:
  - `isBroadcastEnabled()`
  - `detectTactics`

Render broadcast boards with `interactive={false}`. Camera moves change the
board's box, so pointer math is wrong while zoomed or staged.

## Art direction

The look is "premium physical": real objects and real light, as in a
luxury-watch commercial, not a sci-fi HUD.

- **Palette:**

  | Role | Colour |
  | --- | --- |
  | Warm gold (base) | `#c9973f` |
  | Gold highlight | `#f3d27a` |
  | Gold specular | `#fff3c4` |
  | Ivory | `#f5efe2` |
  | Umber shadow | `rgba(28,18,8,.55)` |
  | Ember, for danger | `#e0662f` |
  | Crimson, for threats | `#a8261c` |
  | Sage, for safety | `#7d9a5a` |

  No cyan, teal, neon blue or purple.
- **Matter:**
  - gold-leaf inlay lines and engraved plaques;
  - brass studs, coins and stanchions;
  - velvet rope;
  - gold wire;
  - embers, sparks, dust, smoke and shards.
- **Light:**
  - soft pools on squares;
  - followspots and god rays;
  - specular glints sweeping across gold;
  - rim light on the real pieces.
- **Physics:**
  - anticipation, gravity, squash and stretch;
  - overshoot that settles;
  - contact shadows that shrink with height;
  - camera micro-shake only on real impacts.
- **Labels:** off by default and under review. Every `label` option draws a
  serif small-caps plaque in gold foil on a dark pill. The owner doesn't like
  that style, so the examples and the showreel pass no labels, and a
  follow-up pass will restyle or drop it. A few effects still draw numerals
  by default; see [Text and curved strokes](#text-and-curved-strokes).
- **Lines:** prefer straight threads and light over curved strokes. The
  curved pen strokes of `candidates()` (and the other curved strokes listed
  below) are kept in the API but left out of the showreel and the examples.
- **Board themes:** every effect is tuned to read on light, brown and dark
  boards.
- **Tones.** Zones take a `ZoneTone`: `'gold' | 'ivory' | 'ember' | 'crimson' | 'sage'`.

---

All `ref.broadcast` effects return a handle. Most handles have:

- `ready` (or `entered`), which resolves when the entrance finishes;
- `clear(ms?)`, which fades the effect out and resolves when it is gone.

Handles stay on screen until you clear them, or until `clearCinematics()`.
The examples use `const b = boardRef.current!.broadcast`.

## Zones

| API | What it does |
| --- | --- |
| `zone(squares, ZoneOptions): ZoneHandle` | A travelling spark draws a gold-leaf inlay around any set of squares, presses gilt mounts into the corners and pools warm light inside. Handle: `update(squares, label?)` (morph), `setLabel`, `flash()`, `clear`. Options: `tone`, `label`, `labelPosition`, `style: 'inlay' \| 'mounts' \| 'outline' \| 'fill'`, `light`, `pulse`, `readout`, `id`, `durationMs`. |
| `clearZone(id?, ms?): Promise<void>` | Clear one zone by `id`, or every zone. |
| `lockOn(square, LockOnOptions): LockOnHandle` | A theatre followspot swings onto the square from beyond the board, and the rest of the board dims. `retarget(square)` swings it along an arc. Options: `dim`, `motes`, `label`, `tone`. |
| `corridor(from, to, CorridorOptions): CorridorHandle` | A pool of light rakes a file, rank or diagonal. Each square heats like a metal plate and cools to a held warmth. Options: `label`, `tone`, `hold`, `motes`. |
| `candidates(from, targets, CandidatesOptions): CandidatesHandle` | Candidate moves written as tapered gold pen strokes, with engraved tags. `highlight(i)` runs a glint along one stroke. Each `CandidateTarget` is `{ to, label?, detail?, tone? }`. |
| `velvetStage(squares, VelvetStageOptions): VelvetStageHandle` | The rest of the board sinks under umber velvet. The stage rises under a lamp with a gilt lip and a cast shadow. Options: `veil`, `lift`, `label`, `tone`. |
| `coinDrop(squares, CoinDropOptions): CoinDropHandle` | Numbered gold coins fall, bounce with a puff of dust and wobble flat. `add(squares)` and `remove(square)` change the set. |
| `cordon(squares, CordonOptions): CordonHandle` | Brass stanchions are set down and a velvet rope drops between them, then sags. Default tone: crimson. |

```ts
const z = b.zone(['f7', 'g7', 'h7', 'g8'], { tone: 'gold' });
await z.ready; await z.flash(); await z.update(['d4', 'e4', 'd5', 'e5']);
b.lockOn('f7').retarget('g8');
b.corridor('a1', 'a8', { tone: 'ivory' });
b.velvetStage(['f6', 'g6', 'h6', 'f7', 'g7', 'h7']);
b.coinDrop(['d5', 'e4', 'g4', 'h5'], { numbered: false });
b.cordon(['g4', 'h4', 'g5', 'h5']);
```

## Tactics

Every tactic returns a `TacticHandle` (`{ ready, clear(ms?) }`) and takes
`{ force? }` (and an optional `label?`, off by default) plus the options listed. The real piece elements move:
they strain, lean, flinch and shudder.

| API | What it does |
| --- | --- |
| `pin(pinner, pinned, behind, { kind?: 'absolute' \| 'relative', strain? })` | A gold wire threads under the pinned piece to the piece behind and is nailed with a brass pin. The piece strains and is yanked back. Crimson heat for absolute pins, ember for relative. |
| `skewer(attacker, front, back, { shove? })` | A gold lance strikes the front piece, shoves it aside and runs on into the piece behind. |
| `xray(attacker, through, target)` | The middle piece turns to warm glass as a shaft of light passes through it. |
| `fork(forker, targets, { slam? })` | The forker does a mini-slam, then filaments hit every target on the same frame and each victim flinches. |
| `doubleCheck(king, checkers)` | The board dims and two shafts land on the king together. |
| `discoveredAttack(mover, revealedFrom, target, { revealAtMs?, check? })` | A wedge of light floods the line as the mover steps off. Run it alongside `cinematicMove`. |
| `hanging(square \| squares)` | An undefended piece teeters on an ember pool, its shadow rocking under it. |
| `overloaded(defender, duties) → OverloadedHandle` | Heated tethers run to each duty and the defender is pulled between them. `snap(duty)` breaks one. |
| `trapped(square, { flights? })` | The piece tries every exit and each one is sealed with a brass stud. Exits are computed when `flights` is omitted. |
| `matingNet(kingSquare, { cinch? }) → MatingNetHandle` | Threads seal every flight square and a braided rope noose drops around the king. `cinch()` pulls it tight. |
| `backRank(color, { from?: 'a' \| 'h' })` | An ember crack runs along the back rank into the king, and the pawns become bars. |
| `autoTactics({ side?, limit?, types? }) → TacticHandle & { found }` | Detects tactics in the current position and plays the most significant ones. |
| `detectTactics(position, side?) → DetectedTactic[]` | Pure finder for pins, skewers, forks and hanging pieces (exported from `chessiro-canvas/broadcast`). Results are sorted by value. |

```ts
b.pin('b5', 'c6', 'e8');
b.hanging('g4');
const net = b.matingNet('h8'); await net.ready; await net.cinch();
const o = b.overloaded('e6', ['c6', 'e8']); await o.snap('c6');
import { detectTactics } from 'chessiro-canvas/broadcast';
detectTactics(fen, 'w'); // [{ type: 'fork', by: 'c7', squares: [...], value }, …], most significant first
```

## Analysis

| API | What it does |
| --- | --- |
| `attackWeb(squares \| 'w' \| 'b', AttackWebOptions): AttackWebHandle` | Attack lines as taut metal threads: gold for White, copper for Black. Struck pieces get an ember rim light, defended pieces a sage pool, and squares hit twice or more a counted coin. `xray: true` follows the line through one blocker. |
| `heatmap(values \| 'control', HeatmapOptions): HeatmapHandle` | Territory as warm low sun and umber shade, with a gold-leaf frontier where they meet. `update(values)` cross-fades. Options include `frontier`, `motes` and `numbers`. |
| `threatPulse(square, ThreatPulseOptions): ThreatPulseHandle` | The piece drops like a weight and a wave ripples out through the board. Dust lifts and nearby pieces bob. Use `repeat: Infinity` to loop. |
| `pathTrail(squares, PathTrailOptions): PathTrailHandle` | A variation as an ember comet, with smoke, a cooling burn line and numbered seals. `piece: 'wN'` adds a porcelain ghost that hops along. |
| `pawnStructure(PawnStructureOptions): PawnStructureHandle` | Chains are forged as gold links from their bases. Isolated, doubled and passed pawns are marked; passed pawns get lanterns up the file. `report` holds the data. |
| `weakSquares(squares \| 'w' \| 'b', WeakSquaresOptions)` | Each square cracks and caves in. `'w'` / `'b'` finds that side's holes automatically. |
| `outpost(square, OutpostOptions): OutpostHandle` | The square rises as a gilt slab with its piece on it. Sage struts run to the supporting pawns, which are found automatically. |
| `hologram(square, HologramOptions): HologramHandle` | Museum showcase: a replica rises onto a brass turntable inside a glass vitrine, with a serif plaque. `turntable: 'sway' \| 'spin'`. |

```ts
const web = b.attackWeb('c7', { counts: false }); await web.entered; // straight threads: a fork
const map = b.heatmap('control', { frontier: false }); /* after a move */ map.update('control');
b.threatPulse('f7', { repeat: Infinity });
await b.pathTrail(['f3', 'g5', 'e6', 'c5'], { piece: 'wN', numbers: false }).finished;
b.pawnStructure();
b.weakSquares(['d5']);
b.outpost('d5', { supporters: [] });
b.hologram('e4');
```

## Piece moves and capture effects

These are in the main entry (`ref.cinematicMove`) and need no opt-in.

| `style` | Feel |
| --- | --- |
| `slam` | The piece crouches, rises, hangs, then drops with a heavy impact. |
| `meteor` | Spins in a high arc, then plunges with an ember burst. |
| `quiet` | A small crouch and a weighted glide. A thin gold ring breathes out. |
| `sacrifice` | The piece rises in warm light while the board dims and a shaft opens over the target. It descends slowly and gold rings spread. |
| `charge` | Knights only: rears back, then two hops along the L with hoof dust. |
| `rookLift` | Rises straight up, glides at height, then drops under gravity. |
| `thunder` | Leaves toward the camera and falls from above. Lands with a crater, cracks, wood chips and a heavy shake. |
| `ram` | Charges along the ground, kicking dust on every square, and slides to a stop. |
| `brilliant`, `great`, `smooth` | The original presets. |

`captureEffect` sets what happens to the captured piece. It works with
every style:

| Value | Default for |
| --- | --- |
| `'blast'` | brilliant, slam, meteor |
| `'shatter'` | thunder |
| `'topple'` | charge, rookLift |
| `'knockback'` | ram |
| `'dissolve'` | quiet, sacrifice |

The other new move options:

- `captureSquare` sends the capture effect to another square (en passant).
- `dust` and `glint` toggle the touchdown dust and the post-landing glint.

`castleSwap(..., { style: 'vault' })` glides the king while the rook vaults
over it.

```ts
await board.cinematicMove('d3', 'h7', { style: 'sacrifice' });
await board.cinematicMove('c7', 'e6', { style: 'slam', captureEffect: 'shatter' });
await board.cinematicMove('e5', 'd6', { style: 'quiet', captureSquare: 'd5', captureEffect: 'topple' });
setFen(nextFen); // cinematics never commit the position
```

## CSS 3D stage

This needs `enableBroadcast()`. It uses no WebGL and has no dependencies.

| API | What it does |
| --- | --- |
| `camera.stage3d({ pitch?, yaw?, durationMs? })` | Tilts the board into a tabletop shot. The pieces stand up and face the camera. |
| `camera.flat()` | Back to the flat board. |
| `camera.orbit({ toYaw?, durationMs? })` | Swings around the staged board. |
| `camera.flip3d({ direction?, onMidpoint? })` | Turns the board over. Switch `orientation` in `onMidpoint`. |
| `broadcast.pillars(squares, { height?, heights?, color? })` | Squares rise as stone columns with gold-leaf caps, and the pieces ride on top. Create them after staging. |
| `broadcast.elevate(square, { height?, color? })` | The piece levitates with a growing ground shadow, a rim light and an engraved gold ring. |
| `broadcast.lower3d(ms?)` | Lowers every pillar and lands every elevated piece. |
| `broadcast.camera3d` | The same 3D camera methods, reachable from `ref.broadcast`. |
| `broadcast.board3d()` | `ref.three`, or `null` before `enable3d()`. |

```ts
await board.camera.stage3d({ pitch: 47, yaw: 142 });
const shield = b.pillars(['f7', 'g7', 'h7'], { heights: { g7: 150, f7: 118, h7: 104 } });
await shield.entered; await b.lower3d(); await board.camera.flat();
```

## WebGL 3D board

This needs `enable3d()` and `three`. All of it lives on `ref.three: Board3DController`.

| API | What it does |
| --- | --- |
| `enter(Enter3DOptions): Promise<boolean>` | Crossfades the flat board into a WebGL canvas, using the same squares, frame, highlights and arrows, so only the pieces change. Then it cranes into perspective while the slab, gold inlay, key light and soft shadows arrive. Resolves `false`, and stays 2D, if WebGL, three.js or the model is unavailable. Options: `pitch` (48), `yaw` (-14), `zoom`, `fov`, `target`, `durationMs` (2400), `crossfadeMs`, `model`, `thickness`, `inlay`, `shadows`, `exposure`, `maxDpr` (2). |
| `exit({ durationMs?, crossfadeMs? })` | Flies back overhead, returns to the DOM board and releases every GPU resource. |
| `move(from, to, Move3DOptions)` | 3D move. `style`: `'glide' \| 'lift' \| 'slam' \| 'meteor'`. `capture`: `'topple' \| 'blast' \| 'fade'`. Also takes `arcHeight`, `spins`, `shake`, `particles` and `onImpact`. It doesn't commit the position: commit it yourself and the 3D board follows. |
| `view({ pitch?, yaw?, zoom?, fov?, target?, durationMs? })` | Moves the camera to a shot. `target` is a square or `'center'`. |
| `orbit({ degrees?, toYaw?, pitch?, zoom?, durationMs?, loop? })` | Circles the board. |
| `focus(square, { zoom?, pitch?, yaw?, durationMs? })` | Frames a square. |
| `shake({ intensity?, durationMs? })` | Camera kick. |
| `preload({ model? }): Promise<boolean>` | Warms three.js and the model before `enter()`. |
| `reset()` | Drops straight back to 2D, with no transition. |
| `state` / `active` | `'flat' \| 'loading' \| 'entering' \| '3d' \| 'exiting'`. |

```ts
if (await board.three.enter()) {
  await board.three.orbit({ degrees: 40, durationMs: 3600 });
  await board.three.move('b3', 'f7', { style: 'meteor' }); setFen(afterBxf7);
  await board.three.move('f8', 'f7', { style: 'slam', capture: 'topple' }); setFen(afterRxf7);
  await board.three.exit();
}
```

How it behaves in practice:

- While 3D is active, `cinematicMove` and script `move` steps are routed to
  `three.move`. 2D styles map to the nearest 3D style:
  - thunder → slam;
  - quiet, ram and smooth → glide;
  - everything else → lift.

  `captureEffect` maps the same way: dissolve → fade, shatter → blast,
  knockback → topple.
- The 3D board renders only on demand, so it costs nothing while idle. The
  device pixel ratio is capped at 2, and the canvas resizes with the board.
- The 3D board only reacts when the committed position changes, so
  re-rendering a component that does not change the position never undoes a
  3D move.

## Script steps (`playCinematic`)

Every effect has a step with the same name and arguments. A step waits for
the effect's entrance. The effect then stays up until a later clear step or
`clearCinematics()`.

| Family | Steps |
| --- | --- |
| Zones | `zone {squares, options}`, `zoneClear {id?, durationMs?}`, `lockOn {square}`, `corridor {from, to}`, `candidates {from, targets}`, `velvetStage {squares}`, `coinDrop {squares}`, `cordon {squares}` |
| Tactics | `pin {pinner, pinned, behind}`, `skewer {attacker, front, back}`, `xray {attacker, through, target}`, `fork {forker, targets}`, `doubleCheck {king, checkers}`, `discoveredAttack {mover, revealedFrom, target}`, `hanging {squares}`, `overloaded {defender, duties}`, `trapped {square}`, `matingNet {kingSquare}`, `backRank {color}`, `autoTactics {}` |
| Analysis | `attackWeb {squares}`, `heatmap {values}`, `threatPulse {square}`, `pathTrail {squares}`, `pawnStructure {}`, `weakSquares {squares}`, `outpost {square}`, `hologram {square}` |
| CSS 3D | `stage3d`, `flat`, `orbit`, `flip3d`, `pillars {squares}`, `elevate {square}`, `lower3d {durationMs?}` |
| WebGL 3D | `enter3d`, `exit3d`, `view3d {options}`, `orbit3d`, `focus3d {square}`, `move3d {from, to}` |
| Housekeeping | `broadcastClear` |

Every step also takes `options?`. The original steps still work: `move`,
`camera`, `wait`, `parallel`, `call`, `checkmate`, `spotlight` and the rest.

```ts
const playback = board.playCinematic([
  { type: 'velvetStage', squares: ['f6', 'g6', 'h6', 'f7', 'g7', 'h7', 'f8', 'g8', 'h8'] },
  { type: 'wait', ms: 1800 },
  { type: 'broadcastClear' },
  { type: 'move', from: 'd3', to: 'h7', options: { style: 'sacrifice' } },
  { type: 'call', fn: () => setFen(afterBxh7) },
  { type: 'lockOn', square: 'g8' },
  { type: 'enter3d', options: { durationMs: 2000 } },
  { type: 'orbit3d', options: { degrees: 30 } },
  { type: 'exit3d' },
]);
await playback.finished;
```

## Lifetimes, clearing and reduced motion

- **Clearing.** `clearCinematics()` does all of the following:
  - cancels the running script;
  - clears every broadcast overlay;
  - resets the CSS camera and stage;
  - drops a WebGL board straight back to 2D.

  `broadcast.clear()` clears overlays only.
- **Layers.** Overlays render in two planes inside the camera transform, so
  they zoom and tilt with the board:
  - light, shade and ink go in the *underlay*, under the pieces;
  - matter and plaques go in the *host*, over the pieces.

  A third plane, outside the camera transform, stays fixed on screen.
- **Unmounting.** It tears everything down and leaves no stray animations.
  The tests check this for every family.
- **Reduced motion.** Under `prefers-reduced-motion`:
  - every effect falls back to a static or fade-only version, which still
    resolves;
  - 3D transitions fade straight to their end state;
  - moves become a quiet glide.

  Pass `force: true` to play the full version anyway.

## Bundle size

These are minified ESM sizes, gzipped at level 9, measured on this branch
against `main` built from source.

| Entry (with its shared chunks) | `main` | This branch |
| --- | --- | --- |
| `chessiro-canvas` (index) | 42.6 KB | 57.8 KB (+15.2 KB) |
| `chessiro-canvas/core` | 9.5 KB | 9.5 KB |
| `chessiro-canvas/broadcast` | none | 73.9 KB (about 63 KB more than the index's shared chunks) |
| `chessiro-canvas/3d` (until `enter()`) | none | 1.8 KB |
| 3D engine chunk (loaded by the first `enter()`) | none | 12.4 KB, plus `three` |
| `assets/3d/staunton.glb` (fetched by the first `enter()`) | none | 657 KB (meshopt geometry, 1024 px WebP textures) |

- **Why the index grew.** Almost all of the index's growth comes from the new
  move choreography. `CinematicLayer.tsx` went from about 45 to 77 KB
  minified, and `render/choreography.ts` adds about 11 KB. Boards that never
  call `cinematicMove` still pay for it.
- **Possible fix.** Moving the six new styles and the capture effects behind
  a lazy import, or into the broadcast entry, would bring the index back to
  about 43 KB gzipped.
- **`three`** is a peer dependency, loaded with the engine on the first
  `enter()`.

## 3D asset licence

`assets/3d/staunton.glb` is the "Chess Set" by Riley Queen from Poly Haven
(<https://polyhaven.com/a/chess_set>). It is CC0 1.0 (public domain), free
for any use including commercial, with no attribution required. The credit
is kept in `assets/3d/LICENSE-staunton.txt` anyway.

`scripts/build-3d-assets.mjs` made these changes:

- removed the board and the duplicate pieces;
- kept one geometry per piece type, shared by both colours;
- rescaled so a square is 1 unit;
- re-encoded the textures as 1024 px WebP and the geometry with meshopt.

Rebuild with:

```bash
node scripts/build-3d-assets.mjs --src <dir> [--texture-size 2048]
```

## Text and curved strokes

Owner feedback: no gold text plaques and no curvy arrows. The APIs stay as
they are, but these defaults still draw text or curves:

| Effect | Draws by default | Turn it off |
| --- | --- | --- |
| `pathTrail` | numerals on the waypoint seals | `numbers: false` |
| `coinDrop` | numerals on the coins | `numbered: false` |
| `attackWeb` | a count on squares hit twice or more | `counts: false` |
| `checkmate` (main entry) | a 'CHECKMATE' banner | `banner: null` |
| `candidates` | curved, tapered gold pen strokes | (by design: don't use) |
| `fork` | curved filaments to the targets | use `attackWeb(forker, { counts: false })` for straight threads |
| `outpost` | curved sage struts to the supporting pawns | `supporters: []` |
| `heatmap` | a curved gold-leaf frontier line | `frontier: false` |

Every `label` option is off by default.

## Showreel

The demo's Broadcast studio opens with a **Showreel** group of four produced
sequences. None of them uses labels, banners or curved strokes:

1. **The Greek gift.** A gold-leaf zone around the castled king. Then the
   Bxh7+ `sacrifice`, a `charge` with Ng5+, a `quiet` Qh5 and a `lockOn`
   followspot on h7. The king hunt plays at pace, Qxg7# lands as `thunder`,
   and a `checkmate` topple ends it.
2. **Into the third dimension.** The flat board becomes the WebGL Staunton
   board, followed by an orbit. Bxf7+ as a 3D meteor with a blast capture,
   then …Rxf7 as a 3D slam with a topple, and back to 2D.
3. **Positional squeeze.** Sveshnikov: a control map in light and shade,
   the d5 hole caving in, Nd5 landing (`quiet`) and rising as an outpost,
   then CSS-stage pillars for the knight and the e4 pawn.
4. **Fork!** The knight `charge`s to c7, straight gold threads hit king,
   queen and rook, and the queen falls to a slam with `shatter`.

## Known limitations

- **3D and overlays.** 2D overlays are not drawn on the WebGL board. While 3D
  is up, the canvas covers them. They come back on `exit()`.
- **3D board.**
  - The canvas is clipped to the board's box, so a meteor arc tops out at
    about 3.4 squares.
  - Flying pieces don't collide with other pieces.
  - Coordinates on the 3D slab use the system font, so they can differ
    slightly from DOM notation.
  - Under Vite's dependency pre-bundling, pass `enable3d({ model })` with an
    imported URL (see [Enabling it](#enabling-it)).
- **Overlays don't follow moves.** Handles keep the piece nodes and squares
  they started with. Clear an overlay before playing a move that changes the
  squares it covers.
- **Shared animation properties.** Tactics, rim lights, `outpost` and
  `elevate` all animate the real piece elements. If two of them animate the
  same piece's `translate` at once, the most recent wins.
- **Plain alpha, no blending.** The underlay is its own stacking context, so
  light and shade are plain alpha tuned per board tone, not blend modes.
- **Detection is geometric only.** `detectTactics`, hole and supporter
  detection, and `trapped` / `matingNet` flights use attack geometry, with no
  legality or exchange evaluation. Overloaded pieces and double checks are
  not auto-detected.
- **Plaques can cover pieces.** A plaque sometimes covers the piece next to
  its target (for example `lockOn` on f7, or `corridor` near g8). Labels are
  off by default; leave out `label` to keep them off.
- **No WebGL elevate or pillars.** `elevate` and `pillars` exist only as the
  CSS versions. In WebGL mode they draw underneath the canvas and can't be
  seen. A real 3D lift (the Staunton piece rising off the slab with a
  growing shadow, a gold plinth or column under it) still has to be built
  in `src/three/engine.ts`.
- **`checkmate` stands the king back up.** The toppled king is a temporary
  overlay: once the fall and settle play out, the real piece shows again,
  standing. A sequence that should end on the fallen king needs a hold
  option, which doesn't exist yet.
- **Showcase.** The replica is a flat image on a CSS-3D turntable, so
  `turntable: 'spin'` goes paper-thin at 90°. That is why `'sway'` is the
  default.
- **Original styles.** The pre-existing styles still default to the
  chess.com-style teal, which is a convention for "brilliant":
  - `cinematicMove` styles `brilliant` and `great`;
  - the `teleport` castle glow;
  - `popBadge`.

  The new styles and every broadcast effect use the warm palette.
- **Bundle size.** The main entry grew by 15 KB gzipped (see
  [Bundle size](#bundle-size)).
