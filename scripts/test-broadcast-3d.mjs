// jsdom test for the true-3D toolkit: camera.stage3d / flat / orbit / flip3d
// and broadcast.pillars / elevate / lower3d (+ their playCinematic steps),
// plus the non-WebGL half of the WebGL add-on (`chessiro-canvas/3d`): the
// opt-in seam, the 2D fallback without WebGL, script steps, and the pure
// planner/choreography in three/plan.js when the build has it.
// jsdom has no WAAPI and no CSS.registerProperty, so animate() is a timed stub
// and the stage runs its no-@property fallback — the DOM contract (attributes,
// slab, planes, teardown) is what this test pins down.
//
//   CC_DIST=/path/to/index.js node scripts/test-broadcast-3d.mjs
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><head></head><body><div id="root"></div></body></html>', {
  pretendToBeVisual: true,
  url: 'http://localhost/',
});

let reducedMotion = false;
dom.window.matchMedia = () => ({
  get matches() { return reducedMotion; },
  media: '(prefers-reduced-motion: reduce)',
  addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {},
  onchange: null,
  dispatchEvent() { return false; },
});
class ResizeObserverStub { observe() {} unobserve() {} disconnect() {} }
dom.window.ResizeObserver = ResizeObserverStub;

const animationLog = [];
dom.window.Element.prototype.animate = function animate(keyframes, options) {
  const record = { target: this, keyframes, options, cancelled: false };
  animationLog.push(record);
  const duration = typeof options === 'number' ? options : options?.duration ?? 0;
  const delay = typeof options === 'object' ? options?.delay ?? 0 : 0;
  const iterations = typeof options === 'object' ? options?.iterations ?? 1 : 1;
  let settled = false;
  let resolveFinished;
  let rejectFinished;
  const finished = new Promise((res, rej) => { resolveFinished = res; rejectFinished = rej; });
  finished.catch(() => {});
  let tid = null;
  if (iterations !== Infinity) {
    tid = setTimeout(() => { if (!settled) { settled = true; resolveFinished(); } }, duration * iterations + delay);
  }
  return {
    finished, effect: { target: this, getKeyframes: () => (Array.isArray(keyframes) ? keyframes : []) },
    onfinish: null, oncancel: null,
    addEventListener() {}, removeEventListener() {},
    cancel() {
      record.cancelled = true;
      if (!settled) {
        settled = true;
        if (tid !== null) clearTimeout(tid);
        rejectFinished(new Error('AbortError'));
      }
    },
  };
};

const define = (name, value) => {
  try { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); } catch { globalThis[name] = value; }
};
define('window', dom.window);
define('document', dom.window.document);
define('navigator', dom.window.navigator);
define('HTMLElement', dom.window.HTMLElement);
define('Element', dom.window.Element);
define('Node', dom.window.Node);
define('getComputedStyle', dom.window.getComputedStyle.bind(dom.window));
define('requestAnimationFrame', dom.window.requestAnimationFrame.bind(dom.window));
define('cancelAnimationFrame', dom.window.cancelAnimationFrame.bind(dom.window));
define('ResizeObserver', ResizeObserverStub);
define('matchMedia', dom.window.matchMedia);
define('MutationObserver', dom.window.MutationObserver);
define('Image', dom.window.Image);

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { ChessiroCanvas } = await import(process.env.CC_DIST ?? '../dist/index.js');
// The toolkit ships in the opt-in `broadcast` entry next to index.js.
const { enableBroadcast } = await import((process.env.CC_DIST ?? '../dist/index.js').replace(/index\.js$/, 'broadcast.js'));
enableBroadcast();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
let passes = 0;
function assert(cond, label) {
  if (cond) { passes += 1; console.log(`  ok  ${label}`); } else { failures += 1; console.error(`FAIL  ${label}`); }
}
async function settles(promise, ms, label) {
  const done = await Promise.race([promise.then(() => true, () => true), sleep(ms).then(() => false)]);
  assert(done, label);
}

const FEN = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 b - - 0 9';
const container = document.getElementById('root');
const root = createRoot(container);
const ref = React.createRef();
const render = (props = {}) => flushSync(() => root.render(React.createElement(ChessiroCanvas, {
  ref, position: FEN, interactive: false, showAnimations: false, ...props,
})));
render();
await sleep(50);
assert(!!ref.current, 'board mounted');

const q = (sel) => container.querySelector(sel);
const qa = (sel) => [...container.querySelectorAll(sel)];
const boardRoot = () => q('[data-cc-stage]')?.parentElement;
const host = () => q('[data-broadcast-host]');
const under = () => q('[data-broadcast-underlay]');
const margin = () => q('[data-cc-margin]');

const residue = () => {
  const r = boardRoot();
  return {
    attr: r?.hasAttribute('data-cc3d') || r?.hasAttribute('data-cc3d-stand'),
    transform: r?.style.transform ?? '',
    vars: r ? (r.getAttribute('style') ?? '').split('--cc3d').length - 1 : 0,
    slab: qa('[data-cc3d-slab]').length,
    sheen: qa('[data-cc3d-sheen]').length,
    pillars: qa('[data-cc3d-pillar]').length + qa('[data-cc3d-pillars]').length,
    elev: qa('[data-cc3d-elevate]').length,
    marginHidden: margin()?.style.visibility === 'hidden',
    hostKids: host()?.childElementCount ?? 0,
    underKids: under()?.childElementCount ?? 0,
  };
};
const clean = (label) => {
  const r = residue();
  assert(!r.attr && r.transform === '' && r.vars === 0 && r.slab === 0 && r.sheen === 0
    && r.pillars === 0 && r.elev === 0 && !r.marginHidden && r.hostKids === 0 && r.underKids === 0,
  `${label} ${JSON.stringify(r)}`);
};

console.log('\n-- idle board pays nothing --');
assert(document.querySelectorAll('[data-cc3d-style]').length === 0, 'no 3D stylesheet before any 3D call');
clean('idle board has no 3D residue');
assert(qa('[data-cc-piece]').length === 32 && qa('[data-cc-glyph]').length === 32 && !!q('[data-cc-pieces]'),
  'pieces expose data-cc-piece / data-cc-glyph / data-cc-pieces hooks');

console.log('\n-- camera.stage3d / flat --');
{
  const cam = ref.current.camera;
  const p = cam.stage3d({ durationMs: 60 });
  const r = boardRoot();
  assert(r.hasAttribute('data-cc3d') && r.hasAttribute('data-cc3d-stand'), 'stage3d sets data-cc3d + data-cc3d-stand');
  assert(/perspective\(var\(--cc3d-persp\)\)/.test(r.style.transform) && /rotateX\(var\(--cc3d-pitch\)\)/.test(r.style.transform),
    'root transform is the var-driven camera rig');
  assert(qa('[data-cc3d-slab]').length === 1 && qa('[data-cc3d-slab] > div').length === 7, 'slab built (plate, 4 edges, underside, floor shadow)');
  assert(margin().style.visibility === 'hidden', 'flat margin frame swapped for the 3D plate');
  assert(document.querySelectorAll('[data-cc3d-style]').length === 1, 'scoped stylesheet injected once');
  await settles(p, 3000, 'stage3d resolves');
  assert(r.style.getPropertyValue('--cc3d-pitch') === '50deg' && r.style.getPropertyValue('--cc3d-stand') === '1',
    'end state written to the rig properties (pitch 50, stand 1)');
  await settles(cam.stage3d({ pitch: 40, yaw: 20, durationMs: 30 }), 2000, 're-stage while staged resolves');
  assert(r.style.getPropertyValue('--cc3d-yaw') === '20deg' && qa('[data-cc3d-slab]').length === 1, 're-stage updates yaw, keeps one slab');
  await settles(cam.zoomTo('e5', { durationMs: 20 }), 2000, 'zoomTo while staged resolves');
  assert(r.style.getPropertyValue('--cc3d-zoom') !== '' && Number(r.style.getPropertyValue('--cc3d-zoom')) > 1, 'zoomTo pushes the 3D rig in');
  await settles(cam.zoomOut({ durationMs: 20 }), 2000, 'zoomOut while staged resolves');
  await settles(cam.tilt({ rotateX: 60, durationMs: 20 }), 2000, 'tilt while staged resolves');
  assert(r.style.getPropertyValue('--cc3d-pitch') === '60deg', 'tilt sets the staged pitch');
  const d = cam.drift({ durationMs: 600 });
  d.stop();
  await settles(cam.flat({ durationMs: 60 }), 3000, 'flat resolves');
  clean('flat removes every 3D style and node');
  await settles(cam.flat({ durationMs: 10 }), 500, 'flat on a 2D board is a no-op');
  await settles(cam.stage3d({ standPieces: false, durationMs: 20 }), 2000, 'stage3d without standing pieces resolves');
  assert(!boardRoot().hasAttribute('data-cc3d-stand'), 'standPieces:false leaves pieces flat');
  cam.reset();
  clean('camera.reset() fully restores 2D');
}

console.log('\n-- camera.orbit --');
{
  const cam = ref.current.camera;
  await settles(cam.orbit({ durationMs: 60 }), 4000, 'orbit on a flat board stages then sweeps');
  assert(boardRoot().hasAttribute('data-cc3d'), 'orbit left the board staged');
  const before = animationLog.length;
  await settles(cam.orbit({ loop: true, toYaw: 30, durationMs: 200 }), 1000, 'looping orbit resolves once started');
  const loop = animationLog.slice(before).find((a) => a.options?.iterations === Infinity);
  assert(!loop || loop.options.direction === 'alternate', 'partial looping sweep ping-pongs (fallback path skips loops)');
  ref.current.clearCinematics();
  clean('clearCinematics() stops the orbit and flattens');
}

console.log('\n-- camera.flip3d --');
{
  const cam = ref.current.camera;
  let mid = 0;
  let midStaged = false;
  const p = cam.flip3d({ durationMs: 80, onMidpoint: () => { mid += 1; midStaged = boardRoot().hasAttribute('data-cc3d'); } });
  assert(qa('[data-cc3d-slab]').length === 1, 'flip3d on a flat board builds the slab');
  await settles(p, 3000, 'flip3d resolves');
  assert(mid === 1 && midStaged, 'onMidpoint fired exactly once, mid-flip');
  clean('a flat flip3d tears its temporary stage down');
  await settles(cam.stage3d({ durationMs: 20 }), 2000, 'stage for a staged flip');
  let mid2 = 0;
  await settles(cam.flip3d({ durationMs: 60, direction: -1, onMidpoint: () => { mid2 += 1; } }), 3000, 'staged flip3d resolves');
  assert(mid2 === 1 && boardRoot().hasAttribute('data-cc3d') && boardRoot().style.getPropertyValue('--cc3d-flip') === '0deg',
    'staged flip keeps the stage and lands at flip 0');
  cam.reset();
  clean('reset after a staged flip');
}

console.log('\n-- broadcast.pillars --');
{
  const b = ref.current.broadcast;
  const h = b.pillars(['g7', 'f7', 'h7', 'zz'], { durationMs: 40, staggerMs: 10, heights: { g7: 120 } });
  assert(h.squares.length === 3 && h.squares.every((s) => ['g7', 'f7', 'h7'].includes(s)), 'invalid squares dropped');
  assert(host().querySelectorAll('[data-cc3d-pillar]').length === 3, 'flat board: pillars render in the overlay plane (host)');
  assert(qa('[data-cc3d-pillar] > div').length >= 3 * 5, 'each pillar has a cap and four walls');
  assert(under().childElementCount >= 1, 'flat board: light spill sits in the tactical underlay');
  const g7 = host().querySelector('[data-cc3d-pillar="g7"]');
  assert(g7.style.left === '75%' && g7.style.top === '12.5%', 'g7 placed at col 6 / row 1 (white)');
  assert(g7.querySelectorAll('img').length === 1, 'flat board: a clone of the piece rides the cap');
  await settles(h.entered, 2000, 'pillars entered resolves');
  await settles(h.clear(30), 2000, 'pillars clear() resolves');
  clean('pillars clear() removes every node');

  await settles(ref.current.camera.stage3d({ durationMs: 20 }), 2000, 'stage for staged pillars');
  const before = animationLog.length;
  const h2 = b.pillars(['e4'], { durationMs: 30 });
  assert(under().querySelectorAll('[data-cc3d-pillar]').length === 1 && host().childElementCount === 0,
    'staged: pillars live inside the board\'s 3D context (underlay)');
  const ride = animationLog.slice(before).find((a) => Array.isArray(a.keyframes) && a.keyframes.some((k) => typeof k.translate === 'string' && k.translate.startsWith('0 0 ')));
  assert(!!ride && ride.target.hasAttribute('data-cc-piece'), 'staged: the real piece rides up on translateZ');
  await settles(h2.entered, 2000, 'staged pillars entered');
  b.clear();
  assert(qa('[data-cc3d-pillar]').length === 0 && ride.cancelled, 'broadcast.clear() removes pillars and cancels the ride');
  ref.current.camera.reset();
  clean('reset after staged pillars');
}

console.log('\n-- broadcast.elevate / lower3d --');
{
  const b = ref.current.broadcast;
  const e = b.elevate('b3', { durationMs: 40 });
  const g = under().querySelector('[data-cc3d-elevate="b3"]');
  assert(!!g && g.style.left === '12.5%' && g.style.top === '62.5%', 'elevate ground (shadow + ring) on b3 in the underlay');
  const pieceB3 = qa('[data-cc-piece]').find((el) => el.style.getPropertyValue('--cc3d-cs') === '0');
  assert(!!pieceB3, 'lifted piece hides its standing contact shadow');
  await settles(e.entered, 2000, 'elevate entered resolves');
  const p2 = b.elevate('f6', { durationMs: 20, bob: false });
  const p3 = b.pillars(['d4'], { durationMs: 20 });
  await settles(Promise.all([p2.entered, p3.entered]), 2000, 'second elevate + pillar entered');
  await settles(b.lower3d(30), 3000, 'lower3d lands/lowers everything');
  clean('lower3d leaves nothing behind');
  assert(!pieceB3.style.getPropertyValue('--cc3d-cs'), 'contact-shadow override restored');
  const e2 = b.elevate('e4');
  void e2;
  ref.current.clearCinematics();
  clean('clearCinematics() removes a hovering elevation');
}

console.log('\n-- playCinematic steps --');
{
  const pb = ref.current.playCinematic([
    { type: 'stage3d', options: { durationMs: 30 } },
    { type: 'pillars', squares: ['e4', 'd4'], options: { durationMs: 20 } },
    { type: 'elevate', square: 'f3', options: { durationMs: 20 } },
    { type: 'orbit', options: { toYaw: 25, durationMs: 30 } },
    { type: 'flip3d', options: { durationMs: 30 } },
  ]);
  await settles(pb.finished, 5000, 'script with 3D steps finishes');
  assert(boardRoot().hasAttribute('data-cc3d') && qa('[data-cc3d-pillar]').length === 2 && qa('[data-cc3d-elevate]').length === 1,
    'script left the stage, pillars and elevation up');
  pb.cancel();
  clean('script cancel() tears down the stage and every 3D effect (no ref.camera involved)');

  const pb2 = ref.current.playCinematic([
    { type: 'stage3d', options: { durationMs: 20 } },
    { type: 'pillars', squares: ['e4'], options: { durationMs: 20 } },
    { type: 'lower3d', durationMs: 20 },
    { type: 'flat', options: { durationMs: 20 } },
  ]);
  await settles(pb2.finished, 5000, 'stage → pillars → lower3d → flat script finishes');
  clean('script ending with lower3d + flat is clean');
  const pb3 = ref.current.playCinematic([{ type: 'stage3d', options: { durationMs: 20 } }]);
  await settles(pb3.finished, 2000, 'stage-only script finishes');
  ref.current.broadcast.clear();
  clean('broadcast.clear() flattens a stage started by a script');
}

console.log('\n-- reduced motion --');
{
  reducedMotion = true;
  const cam = ref.current.camera;
  const before = animationLog.length;
  await settles(cam.stage3d(), 300, 'reduced: stage3d resolves at once');
  assert(boardRoot().hasAttribute('data-cc3d') && boardRoot().style.getPropertyValue('--cc3d-pitch') === '50deg',
    'reduced: cuts to the staged end state');
  await settles(cam.orbit({ loop: true }), 300, 'reduced: looping orbit is skipped');
  await settles(cam.orbit({ toYaw: 90 }), 300, 'reduced: orbit cuts to toYaw');
  assert(boardRoot().style.getPropertyValue('--cc3d-yaw') === '90deg', 'reduced: yaw jumped to 90');
  const h = ref.current.broadcast.pillars(['g7']);
  const e = ref.current.broadcast.elevate('b3');
  await settles(Promise.all([h.entered, e.entered]), 300, 'reduced: pillars/elevate enter at once');
  await settles(Promise.all([h.clear(), e.clear()]), 300, 'reduced: clear resolves at once');
  await settles(cam.flat(), 300, 'reduced: flat resolves at once');
  clean('reduced: flat cut back to 2D');
  let mid = 0;
  await settles(cam.flip3d({ onMidpoint: () => { mid += 1; } }), 300, 'reduced: flip3d resolves at once');
  assert(mid === 1, 'reduced: flip3d still fires onMidpoint');
  assert(animationLog.slice(before).every((a) => (a.options?.duration ?? 0) <= 1 || a.options?.iterations !== Infinity),
    'reduced: no looping animations started');
  await settles(cam.stage3d({ durationMs: 30, force: true }), 2000, 'reduced + force: animated stage resolves');
  cam.reset();
  clean('reset after forced stage');
  reducedMotion = false;
}

console.log('\n-- black orientation --');
{
  render({ orientation: 'black' });
  await sleep(20);
  const b = ref.current.broadcast;
  const h = b.pillars(['e2'], { durationMs: 10 });
  const w = host().querySelector('[data-cc3d-pillar="e2"]');
  assert(w && w.style.left === '37.5%' && w.style.top === '12.5%', 'black: e2 maps to col 3 / row 1');
  await h.clear(0);
  const e = b.elevate('b3', { durationMs: 10 });
  const g = under().querySelector('[data-cc3d-elevate="b3"]');
  assert(g && g.style.left === '75%' && g.style.top === '25%', 'black: b3 ground at col 6 / row 2');
  await e.clear(0);
  await settles(ref.current.camera.stage3d({ durationMs: 20 }), 2000, 'black: stage3d resolves');
  await settles(ref.current.camera.zoomTo('a1', { durationMs: 10 }), 2000, 'black: zoomTo a1 resolves');
  ref.current.clearCinematics();
  clean('black: clearCinematics restores 2D');
}

console.log('\n-- WebGL add-on (ref.three): opt-in + 2D fallback --');
{
  render({ orientation: 'white' });
  await sleep(20);
  const distIndex = process.env.CC_DIST ?? '../dist/index.js';
  let threw = '';
  try { void ref.current.three; } catch (e) { threw = String(e.message ?? e); }
  assert(/enable3d/.test(threw), 'ref.three before enable3d() throws a hint naming enable3d()');
  const three3d = await import(distIndex.replace(/index\.js$/, 'three/index.js'));
  assert(typeof three3d.STAUNTON_MODEL_URL === 'string' && /assets\/3d\/staunton\.glb$/.test(three3d.STAUNTON_MODEL_URL),
    'default model URL points at assets/3d/staunton.glb');
  assert(three3d.is3dEnabled() === false, 'is3dEnabled() false before enable3d()');
  three3d.enable3d();
  assert(three3d.is3dEnabled() === true && three3d.supports3d() === false, 'enabled; jsdom reports no WebGL');
  const t = ref.current.three;
  assert(t && t.state === 'flat' && t.active === false, 'ref.three starts flat and inactive');
  assert(ref.current.broadcast.board3d() === t, 'broadcast.board3d() is the same controller as ref.three');
  let ok;
  await settles(t.enter({ durationMs: 10 }).then((v) => { ok = v; }), 2000, 'enter() resolves without WebGL');
  assert(ok === false && t.state === 'flat' && !t.active, 'enter() → false, board stays 2D');
  assert(qa('[data-cc-webgl]').length === 0, 'no WebGL canvas was mounted');
  assert(margin().style.visibility !== 'hidden' && boardRoot().parentElement.style.visibility !== 'hidden', '2D board layers stay visible');
  assert(await t.preload() === false, 'preload() → false without WebGL');
  await settles(Promise.all([
    t.view({ pitch: 30 }), t.orbit({ degrees: 90 }), t.focus('e4'), t.move('e2', 'e4', { style: 'meteor' }), t.shake(), t.exit(),
  ]), 1000, 'every camera/move call resolves at once while flat');
  t.reset();
  assert(t.state === 'flat', 'reset() on a flat board is a no-op');
  const pb = ref.current.playCinematic([
    { type: 'enter3d', options: { durationMs: 10 } },
    { type: 'move3d', from: 'f3', to: 'g5', options: { style: 'slam' } },
    { type: 'orbit3d', options: { degrees: 45 } },
    { type: 'focus3d', square: 'e5' },
    { type: 'view3d', options: { pitch: 40 } },
    { type: 'exit3d' },
  ]);
  await settles(pb.finished, 3000, 'script with every WebGL step finishes (falls back to 2D)');
  ref.current.clearCinematics();
  clean('WebGL fallback leaves no 3D residue');
  assert(qa('[data-cc-piece]').length === 32, 'pieces untouched by the fallback');
}

console.log('\n-- WebGL add-on: position planner + choreography (three/plan.js) --');
{
  const distIndex = process.env.CC_DIST ?? '../dist/index.js';
  let plan = null;
  try { plan = await import(distIndex.replace(/index\.js$/, 'three/plan.js')); } catch { plan = null; }
  // plan.ts is internal (not a dist entry): bundle it from src with esbuild
  // (a tsup dependency) when the build doesn't carry it.
  if (!plan) {
    try {
      const esbuild = await import('esbuild');
      const out = await esbuild.build({
        entryPoints: [new URL('../src/three/plan.ts', import.meta.url).pathname],
        bundle: true, format: 'esm', write: false, platform: 'neutral',
      });
      plan = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
    } catch { plan = null; }
  }
  if (!plan) {
    console.log('  (skipped: build has no three/plan.js entry)');
  } else {
    const M = (o) => new Map(Object.entries(o));
    let p = plan.planSync(M({ e2: 'wP', e7: 'bP' }), M({ e4: 'wP', e7: 'bP' }));
    assert(p.moves.length === 1 && p.moves[0].from === 'e2' && p.moves[0].to === 'e4' && !p.captures.length && !p.rebuild, 'plain move');
    p = plan.planSync(M({ f3: 'wN', e5: 'bP' }), M({ e5: 'wN' }));
    assert(p.moves.length === 1 && p.captures.length === 1 && p.captures[0].square === 'e5' && p.captures[0].by === 'e5', 'capture: victim tied to the mover');
    p = plan.planSync(M({ e1: 'wK', h1: 'wR', a1: 'wR' }), M({ g1: 'wK', f1: 'wR', a1: 'wR' }));
    assert(p.moves.length === 2 && p.moves.some((m) => m.from === 'h1' && m.to === 'f1') && p.moves.some((m) => m.from === 'e1' && m.to === 'g1'), 'castling: king and nearest rook both move');
    p = plan.planSync(M({ e5: 'wP', d5: 'bP' }), M({ d6: 'wP' }));
    assert(p.captures.length === 1 && p.captures[0].square === 'd5' && p.captures[0].by === 'd6', 'en passant victim attributed to the pawn landing beside it');
    p = plan.planSync(M({ b7: 'wP', a8: 'bR' }), M({ a8: 'wQ' }));
    assert(p.moves.length === 1 && p.moves[0].from === 'b7' && p.moves[0].promoteTo === 'wQ' && p.captures[0]?.by === 'a8', 'capture-promotion: pawn flies, becomes a queen, rook is taken');
    p = plan.planSync(M({ a1: 'wR', b1: 'wN', c1: 'wB', d1: 'wQ', e1: 'wK' }), M({ a8: 'bR', b8: 'bN', c8: 'bB', d8: 'bQ', e8: 'bK' }));
    assert(p.rebuild, 'a whole new position is a rebuild, not 10 animations');
    const sq = plan.squareXZ('a1', true);
    const sqB = plan.squareXZ('a1', false);
    assert(sq.x === -3.5 && sq.z === 3.5 && sqB.x === 3.5 && sqB.z === -3.5, 'squareXZ follows orientation (a1 bottom-left for white, top-right for black)');
    assert(plan.facingYaw('w', true) === Math.PI && plan.facingYaw('b', true) === 0 && plan.facingYaw('w', false) === 0, 'pieces face the opponent');
    for (const style of ['glide', 'lift', 'slam', 'meteor']) {
      const prof = plan.resolveMoveProfile({ x: -1, z: 2 }, { x: 1, z: -1 }, { style });
      const a = plan.approachPose(prof, 0);
      const b = plan.approachPose(prof, 1);
      const end = plan.settlePose(prof, 1);
      let peak = 0;
      for (let i = 0; i <= 50; i++) peak = Math.max(peak, plan.approachPose(prof, i / 50).y);
      assert(Math.abs(a.x + 1) < 1e-6 && Math.abs(a.z - 2) < 1e-6 && Math.abs(a.y) < 1e-3
        && Math.abs(b.x - 1) < 1e-6 && Math.abs(b.z + 1) < 1e-6 && Math.abs(b.y) < 1e-3
        && Math.abs(end.sxz - 1) < 0.02 && Math.abs(end.sy - 1) < 0.02 && peak > 0.1
        && Math.abs((b.spin / (2 * Math.PI)) - Math.round(b.spin / (2 * Math.PI))) < 1e-6,
      `${style}: starts on from, lands on to (y=0), rises (peak ${peak.toFixed(2)}), settles unsquashed, whole spins`);
    }
    const slam = plan.resolveMoveProfile({ x: 0, z: 0 }, { x: 2, z: 0 }, { style: 'slam' });
    assert(slam.capture === 'blast' && slam.shake > 0 && slam.approachMs + slam.settleMs === 1560, 'slam defaults: blast capture, camera kick, 1560ms');
    const reduced = plan.resolveMoveProfile({ x: 0, z: 0 }, { x: 2, z: 0 }, { style: 'meteor' }, true);
    assert(reduced.style === 'glide' && !reduced.particles && reduced.shake === 0 && reduced.capture === 'fade', 'reduced motion degrades to a quiet glide');
    const top = { pitch: 0, yaw: 0, zoom: 1, fov: plan.TOP_DOWN_FOV, tx: 0, ty: 0, tz: 0 };
    const shot = { pitch: 48, yaw: -14, zoom: 1, fov: 30, tx: 0, ty: 0, tz: 0 };
    const c0 = plan.lerpCamera(top, shot, 0, 'in');
    const c1 = plan.lerpCamera(top, shot, 1, 'in');
    assert(Math.abs(c0.fov - 1) < 1e-9 && Math.abs(c1.fov - 30) < 1e-9 && c1.pitch === 48, 'camera lerp hits both ends (dolly-zoom fov)');
    assert(plan.lerpCamera(top, shot, 0.3, 'in').fov > plan.lerpCamera(top, shot, 0.3, 'even').fov, "fovLead 'in' opens perspective before the pitch");
    assert(plan.nearestYaw(0, 350) === 360 && plan.nearestYaw(-170, 170) === 190, 'nearestYaw unwinds by whole turns');
    const d1 = plan.cameraDistance(8.75, 1, 1);
    assert(Math.abs(2 * d1 * Math.tan(Math.PI / 360) - 8.75) < 1e-9, 'top-down distance frames the slab exactly');
  }
}

root.unmount();
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures > 0 ? 1 : 0);
