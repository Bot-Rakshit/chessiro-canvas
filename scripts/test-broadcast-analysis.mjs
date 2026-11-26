// jsdom test for the analysis overlays (attackWeb, heatmap, threatPulse, pathTrail,
// pawnStructure, weakSquares, outpost).
// Run against a PRIVATE build: CC_DIST=/path/to/index.js node scripts/test-broadcast-analysis.mjs
// (a built broadcast/effects/attacks.js next to it enables the pure attack-geometry tests).
// jsdom has no WAAPI, so HTMLElement.prototype.animate is patched with a timed stub.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
  pretendToBeVisual: true,
  url: 'http://localhost/',
});

let reducedMotion = false;
dom.window.matchMedia = () => ({
  get matches() { return reducedMotion; },
  media: '(prefers-reduced-motion: reduce)',
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  onchange: null,
  dispatchEvent() { return false; },
});

class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
dom.window.ResizeObserver = ResizeObserverStub;

let liveAnimations = 0;
// Every animate() call is logged so tests can assert on the keyframes an effect
// actually produced (jsdom applies none of them to the element).
const animationLog = [];
dom.window.HTMLElement.prototype.animate = function animate(keyframes, options) {
  const record = { target: this, keyframes, options, cancelled: false };
  animationLog.push(record);
  const duration = (typeof options === 'number' ? options : options?.duration ?? 0);
  const delay = typeof options === 'object' ? options?.delay ?? 0 : 0;
  const iterations = typeof options === 'object' ? options?.iterations ?? 1 : 1;
  let settled = false;
  let resolveFinished;
  let rejectFinished;
  const finished = new Promise((res, rej) => { resolveFinished = res; rejectFinished = rej; });
  finished.catch(() => {});
  liveAnimations += 1;
  let tid = null;
  if (iterations !== Infinity) {
    tid = setTimeout(() => {
      if (!settled) {
        settled = true;
        liveAnimations -= 1;
        resolveFinished();
      }
    }, duration + delay);
  }
  return {
    finished,
    onfinish: null,
    oncancel: null,
    addEventListener() {},
    removeEventListener() {},
    cancel() {
      record.cancelled = true;
      if (!settled) {
        settled = true;
        liveAnimations -= 1;
        if (tid !== null) clearTimeout(tid);
        rejectFinished(new Error('AbortError: animation cancelled'));
      }
    },
  };
};

const define = (name, value) => {
  try {
    Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  } catch {
    globalThis[name] = value;
  }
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
const { default: nodePath } = await import('node:path');
const { pathToFileURL } = await import('node:url');
const { existsSync } = await import('node:fs');
const distEntry = process.env.CC_DIST ?? new URL('../dist/index.js', import.meta.url).pathname;
const { ChessiroCanvas } = await import(pathToFileURL(nodePath.resolve(distEntry)).href);
// The toolkit ships in the opt-in `broadcast` entry next to index.js.
const { enableBroadcast } = await import(pathToFileURL(nodePath.resolve(distEntry).replace(/index\.js$/, 'broadcast.js')).href);
enableBroadcast();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`  ok  ${label}`);
  else { failures += 1; console.error(`FAIL  ${label}`); }
}
function withTimeout(promise, ms, label) {
  return Promise.race([promise.then(() => true), sleep(ms).then(() => false)]).then((done) => assert(done, label));
}

// ── Pure attack geometry ──
const distDir = nodePath.dirname(nodePath.resolve(distEntry));
const attacksPath = [nodePath.join(distDir, 'attacks.js'), nodePath.join(distDir, 'broadcast/effects/attacks.js')].find((p) => existsSync(p)) ?? '';
// attacks.ts is internal (not a dist entry): bundle it on the fly from src
// with esbuild (a tsup dependency) when no private build sits next to CC_DIST.
async function loadAttacks() {
  if (existsSync(attacksPath)) return import(pathToFileURL(attacksPath).href);
  try {
    const esbuild = await import('esbuild');
    const out = await esbuild.build({
      entryPoints: [new URL('../src/broadcast/effects/attacks.ts', import.meta.url).pathname],
      bundle: true, format: 'esm', write: false, platform: 'neutral',
    });
    return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  } catch {
    return null;
  }
}
const A = await loadAttacks();
async function loadPawns() {
  try {
    const esbuild = await import('esbuild');
    const out = await esbuild.build({
      entryPoints: [new URL('../src/broadcast/effects/pawns.ts', import.meta.url).pathname],
      bundle: true, format: 'esm', write: false, platform: 'neutral',
    });
    return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
  } catch {
    return null;
  }
}
const PW = await loadPawns();
if (A) {
  console.log('\n-- attack geometry --');
  const P = (entries) => new Map(entries.map(([sq, c, r]) => [sq, { color: c, role: r }]));
  const pos = P([['b3', 'w', 'b'], ['f7', 'b', 'p'], ['g8', 'b', 'k'], ['a2', 'w', 'p'], ['e4', 'w', 'p'], ['f3', 'w', 'n']]);
  const bishop = A.attackedSquares('b3', pos);
  assert(['c4', 'd5', 'e6', 'f7', 'a4', 'c2', 'a2'].every((s) => bishop.includes(s)), 'bishop rays reach the first blockers');
  assert(!bishop.includes('g8'), 'bishop ray stops at the first blocker');
  const xr = A.attackedSquares('b3', pos, { xray: true });
  assert(xr.includes('g8'), 'x-ray continues through one blocker to g8');
  const rays = A.pieceRays('b3', pos, { xray: true });
  const ne = rays.find((r) => r.dir[0] === 1 && r.dir[1] === 1);
  assert(ne.blocker === 'f7' && ne.throughBlocker === 'g8' && ne.through.join() === 'g8', 'x-ray ray reports blocker + through blocker');
  assert(A.attackedSquares('e4', pos).sort().join() === 'd5,f5', 'white pawn attacks diagonally forward');
  assert(A.attackedSquares('f7', pos).sort().join() === 'e6,g6', 'black pawn attacks diagonally down');
  assert(A.attackedSquares('f3', pos).length === 8, 'knight on f3 has eight targets');
  assert(A.attackedSquares('g8', pos).length === 5, 'king on g8 has five targets');
  const ctl = A.controlMap(pos);
  assert(ctl.d5 === 2 && ctl.g6 === -1 && ctl.e6 === undefined, 'controlMap is white minus black attackers');
} else {
  console.log('\n(skipping attack geometry: attacks.ts could not be loaded)');
}
if (PW) {
  console.log('\n-- pawn structure geometry --');
  const P = (entries) => new Map(entries.map(([sq, c, r]) => [sq, { color: c, role: r }]));
  // The pawn-skeleton study: 2r3k1/5p2/2p1p3/3pP2p/P2P4/2P3P1/6P1/3R2K1
  const study = P([
    ['a4', 'w', 'p'], ['c3', 'w', 'p'], ['d4', 'w', 'p'], ['e5', 'w', 'p'], ['g3', 'w', 'p'], ['g2', 'w', 'p'],
    ['c6', 'b', 'p'], ['d5', 'b', 'p'], ['e6', 'b', 'p'], ['f7', 'b', 'p'], ['h5', 'b', 'p'],
    ['g1', 'w', 'k'], ['g8', 'b', 'k'],
  ]);
  const r = PW.readPawns(study);
  assert(r.chains.some((c) => c.join() === 'c3,d4,e5'), 'white chain c3-d4-e5 walked from its base');
  assert(r.bases.includes('c3') && r.bases.includes('c6') && r.bases.includes('f7'), 'chain bases: c3, c6 and f7');
  assert(['a4', 'g2', 'g3', 'h5'].every((s) => r.isolated.includes(s)) && !r.isolated.includes('d4'), 'isolated pawns found');
  assert(r.doubled.length === 1 && r.doubled[0].join() === 'g2,g3', 'doubled g-pawns found');
  assert(r.passed.includes('a4') && !r.passed.includes('e5') && !r.passed.includes('h5'), 'passed pawns: a4 only among the candidates');
  assert(r.links.some((l) => l.from === 'c3' && l.to === 'd4' && l.depth === 0) && r.links.some((l) => l.from === 'd4' && l.to === 'e5' && l.depth === 1), 'links carry their depth from the base');
  const white = PW.readPawns(study, 'w');
  assert(white.chains.length === 1 && !white.isolated.includes('h5'), 'side filter reads one colour');
  // Sveshnikov: d5 can never be covered by a black pawn again.
  const sv = P([['a6', 'b', 'p'], ['b5', 'b', 'p'], ['d6', 'b', 'p'], ['e5', 'b', 'p'], ['f7', 'b', 'p'], ['g7', 'b', 'p'], ['h7', 'b', 'p'], ['e4', 'w', 'p']]);
  const holes = PW.holes(sv, 'b');
  assert(holes.includes('d5') && !holes.includes('f5') && !holes.includes('d6'), 'holes: d5 is a hole for Black, f5 is not');
  assert(PW.pawnSupporters(sv, 'd5', 'w').join() === 'e4', 'e4 supports d5');
} else {
  console.log('\n(skipping pawn geometry: pawns.ts could not be loaded)');
}

// ── Mount ──
const PLACEMENT = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1';
const container = document.getElementById('root');
const root = createRoot(container);
const ref = React.createRef();
const mount = (orientation = 'white') => flushSync(() => root.render(React.createElement(ChessiroCanvas, {
  ref, position: PLACEMENT, orientation, interactive: false, showAnimations: false,
})));
mount();
await sleep(80);
assert(!!ref.current, 'board ref attached');

const plane = (name) => container.querySelector(`[data-broadcast-${name}]`);
const kids = (name) => plane(name)?.children.length ?? -1;
const total = () => kids('host') + kids('underlay') + kids('hud');
const b = () => ref.current.broadcast;
assert(plane('host') && plane('underlay') && plane('hud'), 'broadcast planes exist');
assert(typeof b().attackWeb === 'function' && typeof b().heatmap === 'function'
  && typeof b().threatPulse === 'function' && typeof b().pathTrail === 'function'
  && typeof b().pawnStructure === 'function' && typeof b().weakSquares === 'function'
  && typeof b().outpost === 'function', 'analysis APIs exposed');

console.log('\n-- attackWeb --');
let web = b().attackWeb('w', { durationMs: 120, staggerMs: 5, pieceStaggerMs: 8 });
assert(kids('underlay') === 1 && kids('host') === 1, 'attackWeb mounts one layer on underlay and one on host');
assert(plane('underlay').querySelectorAll('div').length > 40, 'underlay holds beams and nodes');
const pieceLayer = container.querySelector('[data-cc-pieces]');
const rimLit = (since = 0) => animationLog.slice(since).filter((r) => pieceLayer?.contains(r.target)
  && Array.isArray(r.keyframes) && r.keyframes.some((k) => typeof k.filter === 'string' && k.filter.includes('drop-shadow')));
assert(rimLit().length >= 2, 'struck enemy pieces catch a rim light on the real piece');
assert(web.targets.includes('f7') && web.targets.includes('e5'), 'white web reaches f7 and e5');
await withTimeout(web.entered, 3000, 'attackWeb entered resolves');
await withTimeout(web.clear(0), 1000, 'attackWeb clear resolves');
assert(total() === 0, 'attackWeb clear removed every node');
await withTimeout(web.clear(0), 500, 'attackWeb clear is idempotent');

web = b().attackWeb('b3', { xray: true, durationMs: 100 });
assert(web.targets.includes('g8') && web.targets.includes('f7'), 'x-ray web targets f7 and the king behind it');
const xrayDash = [...plane('host').querySelectorAll('div')].some((d) => d.style.transform.startsWith('rotate'));
assert(xrayDash, 'x-ray continuation is dashed and drawn on the host plane');
const plain = b().attackWeb('b3', { durationMs: 100 });
assert(!plain.targets.includes('g8'), 'without xray the ray stops at f7');
await plain.clear(0);
await web.clear(0);
assert(total() === 0, 'x-ray + plain webs cleaned up');

const single = b().attackWeb('e5', { durationMs: 80 });
assert(single.targets.length > 0, 'attackWeb accepts a single square');
const empty = b().attackWeb('e3', { durationMs: 80 });
assert(empty.targets.length === 0, 'attackWeb on an empty square is a quiet no-op set');
b().clear();
assert(total() === 0, 'broadcast.clear() removed attack webs');

console.log('\n-- heatmap --');
let heat = b().heatmap('control', { numbers: true, waveMs: 5, durationMs: 80 });
assert(kids('underlay') === 1 && kids('host') === 0, 'heatmap lives on the underlay only');
assert(plane('underlay').querySelectorAll('svg path').length >= 3, 'heatmap lays a gold frontier between light and shade');
assert(plane('underlay').querySelectorAll('div').length > 60, 'heatmap built blobs and numbers');
assert([...plane('underlay').querySelectorAll('div')].some((d) => /^[+−]?\d$/.test(d.textContent.trim()) && d.textContent.trim() !== ''), 'heatmap prints numbers when asked');
await withTimeout(heat.entered, 2000, 'heatmap entered resolves');
heat.update({ e4: 1, e5: -1, d4: 0.5 }, { durationMs: 60 });
heat.update('control', { durationMs: 60 });
await sleep(100);
assert(kids('underlay') === 1, 'heatmap update keeps a single layer');
await withTimeout(heat.clear(0), 1000, 'heatmap clear resolves');
assert(total() === 0, 'heatmap clear removed every node');
heat.update('control');
assert(total() === 0, 'update after clear is harmless');
heat = b().heatmap({ a1: 2, h8: -2 }, { revealFrom: 'a1', waveMs: 5, durationMs: 60 });
assert(plane('underlay').querySelectorAll('div').length >= 4, 'explicit values heatmap renders');
ref.current.clearCinematics();
assert(total() === 0, 'clearCinematics removed the heatmap');

console.log('\n-- threatPulse --');
const finite = b().threatPulse('f7', { expandMs: 400, gapMs: 20, rings: 2, radius: 2 });
assert(kids('underlay') === 1 && kids('host') === 1, 'threatPulse mounts tiles on underlay and rings on host');
assert(plane('underlay').querySelectorAll('div').length >= 15, 'threatPulse lights a Chebyshev tile field');
await withTimeout(finite.entered, 3000, 'threatPulse entered resolves');
await withTimeout(finite.finished, 4000, 'finite threatPulse finishes by itself');
await sleep(500);
assert(total() === 0, 'finite threatPulse removed itself');

const loop = b().threatPulse('e1', { repeat: Infinity, expandMs: 300, gapMs: 20, radius: 2 });
await withTimeout(loop.entered, 3000, 'looping threatPulse reaches entered');
let loopDone = false;
loop.finished.then(() => { loopDone = true; });
await sleep(900);
assert(!loopDone && total() > 0, 'repeat: Infinity keeps pulsing until cleared');
await withTimeout(loop.clear(0), 1000, 'looping threatPulse clear resolves');
await sleep(20);
assert(loopDone && total() === 0, 'clear() resolves finished and removes the pulse');

console.log('\n-- pathTrail --');
const trail = b().pathTrail(['f3', 'g5', 'e6'], { piece: 'wN', segmentMs: 120, dwellMs: 30 });
assert(kids('underlay') === 1 && kids('host') === 1, 'pathTrail mounts ribbon on underlay and markers on host');
assert(plane('underlay').querySelectorAll('svg path').length >= 10, 'ribbon polygons drawn');
assert(plane('host').querySelector('img') !== null, 'ghost piece flies along the path');
assert([...plane('host').querySelectorAll('div')].filter((d) => d.children.length === 0 && (d.textContent === '1' || d.textContent === '2')).length === 2, 'numbered waypoint markers 1 and 2');
await withTimeout(trail.finished, 4000, 'pathTrail finished resolves');
assert(total() === 2, 'pathTrail persists after finishing');
await withTimeout(trail.clear(0), 1000, 'pathTrail clear resolves');
assert(total() === 0, 'pathTrail clear removed every node');
const labelled = b().pathTrail(['e2', 'e4'], { labels: ['e4'], startMarker: false, segmentMs: 100 });
assert([...plane('host').querySelectorAll('div')].some((d) => d.textContent === 'e4'), 'custom labels replace numbers');
b().clear();
const bad = b().pathTrail(['e2'], {});
await withTimeout(bad.finished, 500, 'pathTrail with fewer than two squares resolves');
assert(total() === 0, 'degenerate pathTrail draws nothing');

console.log('\n-- pawnStructure --');
let ps = b().pawnStructure({ labels: true, linkMs: 60 });
assert(ps.report.chains.some((c) => c.join() === 'c7,d6,e5'), 'Ruy: black chain c7-d6-e5');
assert(ps.report.bases.includes('c7') && ps.report.bases.includes('a6'), 'Ruy: bases c7 and a6');
assert(kids('underlay') === 1 && kids('host') === 1, 'pawnStructure mounts links on the underlay and labels on the host');
assert([...plane('host').querySelectorAll('div')].some((d) => d.textContent === 'Base'), 'base plaques drawn');
await withTimeout(ps.ready, 4000, 'pawnStructure ready resolves');
await withTimeout(ps.clear(0), 1000, 'pawnStructure clear resolves');
assert(total() === 0, 'pawnStructure clear removed every node');
ps = b().pawnStructure({ side: 'w', chains: false });
assert(ps.report.chains.length === 0 && ps.report.bases.length === 0, 'chains: false draws no chains');
b().clear();
assert(total() === 0, 'broadcast.clear() removed the structure');

console.log('\n-- weakSquares --');
let ws = b().weakSquares(['d5', 'f5'], { label: 'Holes', durationMs: 120, staggerMs: 20 });
assert(ws.squares.join() === 'd5,f5', 'explicit squares are drawn');
assert(plane('underlay').querySelectorAll('svg path').length >= 10, 'craters crack before caving in');
assert([...plane('host').querySelectorAll('div')].some((d) => d.textContent === 'Holes'), 'crater plaque drawn');
await withTimeout(ws.ready, 3000, 'weakSquares ready resolves');
await withTimeout(ws.clear(0), 1000, 'weakSquares clear resolves');
assert(total() === 0, 'weakSquares clear removed every node');
ws = b().weakSquares('b', { durationMs: 80 });
assert(Array.isArray(ws.squares) && ws.squares.every((s) => /^[a-h][56]$/.test(s)), "'b' resolves to holes on Black's 3rd/4th ranks");
await ws.clear(0);

console.log('\n-- outpost --');
const logBefore = animationLog.length;
let op = b().outpost('f3', { label: 'Outpost', durationMs: 200 });
assert(op.supporters.join() === 'g2', 'f3 outpost is supported by g2');
assert(kids('underlay') === 1 && kids('host') === 1, 'outpost mounts plinth on the underlay and light on the host');
const rode = animationLog.slice(logBefore).some((r) => pieceLayer?.contains(r.target) && Array.isArray(r.keyframes) && r.keyframes.some((k) => typeof k.translate === 'string' && k.translate !== '0 0'));
assert(rode, 'the piece rides the plinth up');
await withTimeout(op.ready, 3000, 'outpost ready resolves');
const exitLog = animationLog.length;
await withTimeout(op.clear(60), 1500, 'outpost clear resolves');
assert(animationLog.slice(exitLog).some((r) => pieceLayer?.contains(r.target) && Array.isArray(r.keyframes) && r.keyframes.some((k) => k.translate === '0 0')), 'the piece is set back down on clear');
assert(total() === 0, 'outpost clear removed every node');
op = b().outpost('e3', { side: 'w', supporters: ['d2', 'f2'] });
assert(op.supporters.join() === 'd2,f2', 'explicit supporters are used');
await op.clear(0);
assert(total() === 0, 'empty-square outpost cleaned up');

console.log('\n-- scripted steps --');
const play = ref.current.playCinematic([
  { type: 'attackWeb', squares: 'b3', options: { xray: true, durationMs: 80 } },
  { type: 'heatmap', values: 'control', options: { waveMs: 5, durationMs: 60 } },
  { type: 'threatPulse', square: 'f7', options: { repeat: Infinity, expandMs: 300, radius: 2 } },
  { type: 'pathTrail', squares: ['f3', 'g5'], options: { segmentMs: 100 } },
  { type: 'threatPulse', square: 'e5', options: { expandMs: 250, gapMs: 10, radius: 1 } },
  { type: 'pawnStructure', options: { linkMs: 60 } },
  { type: 'weakSquares', squares: ['d5'], options: { durationMs: 100 } },
  { type: 'outpost', square: 'f3', options: { durationMs: 150 } },
]);
await withTimeout(play.finished, 12000, 'script with analysis steps completes');
assert(kids('underlay') >= 7, 'persistent analysis effects stay up after the script');
ref.current.clearCinematics();
assert(total() === 0, 'clearCinematics removed every analysis overlay');
const play2 = ref.current.playCinematic([
  { type: 'attackWeb', squares: 'w' },
  { type: 'broadcastClear' },
]);
await withTimeout(play2.finished, 6000, 'broadcastClear step ends the script');
assert(total() === 0, 'broadcastClear step removed the web');
const play3 = ref.current.playCinematic([{ type: 'pathTrail', squares: ['a1', 'a8'], options: { segmentMs: 4000 } }]);
await sleep(60);
play3.cancel();
await withTimeout(play3.finished, 1000, 'cancel resolves a long pathTrail step');
assert(total() === 0, 'cancel removed the trail');

console.log('\n-- reduced motion --');
reducedMotion = true;
const rWeb = b().attackWeb('w');
await withTimeout(rWeb.entered, 1000, 'reduced attackWeb resolves');
assert(kids('underlay') === 1, 'reduced attackWeb still draws static beams');
const logLen = animationLog.length;
const rHeat = b().heatmap('control', { numbers: true });
await withTimeout(rHeat.entered, 1000, 'reduced heatmap resolves');
const rPulse = b().threatPulse('f7');
await withTimeout(rPulse.entered, 1000, 'reduced threatPulse entered resolves');
const rTrail = b().pathTrail(['f3', 'g5', 'e6'], { piece: 'auto' });
await withTimeout(rTrail.finished, 1000, 'reduced pathTrail resolves');
const rPawns = b().pawnStructure({ labels: true });
await withTimeout(rPawns.ready, 1000, 'reduced pawnStructure resolves');
const rHoles = b().weakSquares(['d5']);
await withTimeout(rHoles.ready, 1000, 'reduced weakSquares resolves');
const rPost = b().outpost('f3');
await withTimeout(rPost.ready, 1000, 'reduced outpost resolves');
assert(!animationLog.slice(logLen).some((r) => r.options?.iterations === Infinity), 'reduced motion starts no infinite loops');
assert(plane('host').querySelector('img') !== null, 'reduced pathTrail shows the ghost at its destination');
await withTimeout(rPulse.finished, 4000, 'reduced finite threatPulse still finishes');
await Promise.all([rWeb.clear(0), rHeat.clear(0), rTrail.clear(0), rPawns.clear(0), rHoles.clear(0), rPost.clear(0)]);
assert(total() === 0, 'reduced effects clean up');
reducedMotion = false;
const forced = b().attackWeb('b3', { force: true, durationMs: 100 });
assert(animationLog.slice(logLen).some((r) => r.options?.iterations === Infinity), 'force: true plays loops despite reduced motion preference');
await forced.clear(0);

console.log('\n-- black orientation --');
mount('black');
await sleep(40);
// e1 for black at bottom: file e -> col 3, rank 1 -> row 0
const bp = b().threatPulse('e1', { repeat: Infinity, expandMs: 300, radius: 1 });
const boxes = [...plane('host').querySelectorAll('div')].filter((d) => d.style.left === '37.5%' && d.style.top === '0%');
assert(boxes.length >= 1, 'threatPulse lock sits at col 3,row 0 when black is at the bottom');
await bp.clear(0);
const bt = b().pathTrail(['e1', 'e2'], { startMarker: true, segmentMs: 100 });
const marks = [...plane('host').querySelectorAll('div')].filter((d) => d.style.left === '37.5%' && d.style.top === '0%');
assert(marks.length >= 1, 'pathTrail start marker honours black orientation');
await bt.clear(0);
const bo = b().outpost('e1', { side: 'w', supporters: [] });
assert([...plane('underlay').querySelectorAll('div')].some((d) => { const l = parseFloat(d.style.left); const t = parseFloat(d.style.top); return d.style.left.endsWith('%') && l >= 37.5 && l < 38.5 && t >= 0 && t < 1; }), 'outpost plinth honours black orientation');
await bo.clear(0);
const bw = b().attackWeb('e1');
assert(bw.targets.length > 0 && total() > 0, 'attackWeb works with black at the bottom');
await bw.clear(0);
mount('white');
await sleep(40);

console.log('\n-- teardown --');
b().attackWeb('w');
b().heatmap('control');
b().threatPulse('f7', { repeat: Infinity });
b().pathTrail(['f3', 'g5', 'e6']);
assert(total() >= 7, 'four effects stacked at once');
ref.current.clearCinematics();
assert(total() === 0, 'clearCinematics clears stacked effects');
const pendingAtUnmount = b().threatPulse('f7', { repeat: Infinity, expandMs: 400 });
const pendingHeat = b().heatmap('control');
await sleep(30);
ref.current.clearCinematics();
root.unmount();
await withTimeout(pendingAtUnmount.entered, 1500, 'pending entrance resolves when cleared before unmount');
await withTimeout(pendingAtUnmount.finished, 1500, 'pending looping pulse resolves finished when cleared');
await withTimeout(pendingHeat.entered, 1500, 'pending heatmap entrance resolves when cleared');
await sleep(50);
assert(liveAnimations === 0, 'no stray WAAPI animations after clear + unmount');

if (failures > 0) {
  console.error(`\n${failures} analysis test(s) failed`);
  process.exit(1);
}
console.log('\nanalysis tests passed');
