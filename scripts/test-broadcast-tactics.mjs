// jsdom test for the tactics family (pin, skewer, xray, fork, doubleCheck,
// discoveredAttack, hanging, overloaded, trapped, matingNet, backRank,
// autoTactics) and the pure detectTactics helper.
// Run against a PRIVATE build: CC_DIST=/path/to/index.js node scripts/test-broadcast-tactics.mjs
// (the broadcast entry is read from broadcast.js next to it).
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
    reverse() {},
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
const distEntry = process.env.CC_DIST ?? new URL('../dist/index.js', import.meta.url).pathname;
const { ChessiroCanvas } = await import(pathToFileURL(nodePath.resolve(distEntry)).href);
const broadcastEntry = nodePath.resolve(distEntry).replace(/index\.js$/, 'broadcast.js');
const { enableBroadcast, detectTactics } = await import(pathToFileURL(broadcastEntry).href);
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

// ── detectTactics (pure) ──
console.log('\n-- detectTactics --');
assert(typeof detectTactics === 'function', 'detectTactics is exported from the broadcast entry');
const find = (list, type, squares) => list.find((t) => t.type === type && t.squares.join() === squares.join());
const ruy = detectTactics('r1bqkbnr/ppp2ppp/2np4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 4');
const absPin = find(ruy, 'pin', ['b5', 'c6', 'e8']);
assert(absPin && absPin.absolute === true && absPin.by === 'w', 'absolute pin Bb5 / Nc6 / Ke8');
assert(ruy[0] === absPin, 'absolute pin ranks first');
const qgd = detectTactics('rnbqkb1r/ppp2ppp/4pn2/3p2B1/2PP4/2N5/PP2PPPP/R2QKBNR b KQkq - 3 4');
const relPin = find(qgd, 'pin', ['g5', 'f6', 'd8']);
assert(relPin && relPin.absolute === false, 'relative pin Bg5 / Nf6 / Qd8');
const skw = detectTactics('3q4/8/8/3k4/8/8/5PPP/3R2K1 b - - 0 1');
assert(!!find(skw, 'skewer', ['d1', 'd5', 'd8']), 'skewer Rd1 / Kd5 / Qd8');
const frk = detectTactics('r3kb1r/ppN2ppp/4qn2/8/8/8/PPP2PPP/R1B1KB1R b KQkq - 0 1');
const fork = frk.find((t) => t.type === 'fork');
assert(fork && fork.squares[0] === 'c7' && ['e8', 'e6', 'a8'].every((s) => fork.squares.includes(s)), 'royal fork Nc7 hits e8, e6 and a8');
assert(fork.squares[1] === 'e8', 'fork targets are sorted most valuable first');
const hng = detectTactics('r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/5N1P/PPPP1PP1/RNBQK2R b KQkq - 0 5');
assert(!!find(hng, 'hanging', ['g4']), 'hanging Bg4');
assert(!hng.some((t) => t.type === 'pin' && t.squares[1] === 'f7'), 'a pawn pinned to a defended knight is not reported');
const onlyBlack = detectTactics('r2qkbnr/ppp2ppp/2np4/4p3/2B1P1b1/5N1P/PPPP1PP1/RNBQK2R b KQkq - 0 5', 'b');
assert(onlyBlack.every((t) => t.by === 'b') && !onlyBlack.some((t) => t.type === 'hanging' && t.squares[0] === 'g4'), 'sideToMove filters to tactics that side exploits');
const asMap = new Map([['b5', { color: 'w', role: 'b' }], ['c6', { color: 'b', role: 'n' }], ['e8', { color: 'b', role: 'k' }]]);
assert(!!find(detectTactics(asMap), 'pin', ['b5', 'c6', 'e8']), 'accepts a Pieces map');
assert(detectTactics('8/8/8/8/8/8/8/8 w - - 0 1').length === 0, 'empty board finds nothing');
assert(detectTactics('start').length === 0, 'starting position is quiet');

// ── Mount ──
const container = document.getElementById('root');
const root = createRoot(container);
const ref = React.createRef();
const mount = (position, orientation = 'white') => flushSync(() => root.render(React.createElement(ChessiroCanvas, {
  ref, position, orientation, interactive: false, showAnimations: false,
})));
mount('r1bqkbnr/ppp2ppp/2np4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 4');
await sleep(80);
assert(!!ref.current, 'board ref attached');
const plane = (name) => container.querySelector(`[data-broadcast-${name}]`);
const tacticNodes = () => container.querySelectorAll('[data-cc-tactic]').length;
const kids = (name) => plane(name)?.children.length ?? -1;
const total = () => kids('host') + kids('underlay');
const b = () => ref.current.broadcast;
const names = ['pin', 'skewer', 'xray', 'fork', 'doubleCheck', 'discoveredAttack', 'hanging', 'overloaded', 'trapped', 'matingNet', 'backRank', 'autoTactics'];
assert(names.every((n) => typeof b()[n] === 'function'), 'every tactics API is exposed on ref.broadcast');
const pieceEl = (sq) => {
  // Pieces are positioned by percent transforms; find the one on `sq` (white at the bottom).
  const f = sq.charCodeAt(0) - 97;
  const r = 7 - (sq.charCodeAt(1) - 49);
  return [...container.querySelectorAll('[data-cc-piece]')].find((el) => el.style.transform === `translate(${f * 100}%, ${r * 100}%)`);
};
const animatedOn = (el, prop) => animationLog.some((a) => (a.target === el || el?.contains(a.target)) && Array.isArray(a.keyframes) && a.keyframes.some((k) => prop in k));

console.log('\n-- pin (full motion) --');
const mark = animationLog.length;
const pin = b().pin('b5', 'c6', 'e8', { label: 'Pinned' });
assert(kids('underlay') === 1 && kids('host') === 2, 'pin mounts a wire plane under the pieces, a nail plane and a plaque over them');
const under = plane('underlay');
assert(under.querySelectorAll('path[vector-effect="non-scaling-stroke"]').length >= 8, 'wire strands are non-scaling strokes');
assert(under.querySelectorAll('ellipse').length >= 2, 'light / heat pools under pinner and king');
assert(plane('host').textContent.includes('Pinned'), 'plaque text rendered');
await withTimeout(pin.ready, 6000, 'pin ready resolves after the first strain');
const knight = pieceEl('c6');
assert(!!knight, 'found the pinned knight node');
assert(animatedOn(knight, 'translate'), 'the pinned piece strains on its real node (translate)');
assert(animationLog.slice(mark).some((a) => a.target === knight.querySelector('[data-cc-glyph]') && a.keyframes.some((k) => 'rotate' in k)), 'the pinned glyph leans (rotate)');
assert(knight.querySelector('[data-cc-glyph]').style.transformOrigin === '50% 88%', 'glyph pivots at its foot while held');
await withTimeout(pin.clear(60), 2000, 'pin clear resolves');
assert(total() === 0 && tacticNodes() === 0, 'pin clear removed every node');
assert(knight.querySelector('[data-cc-glyph]').style.transformOrigin !== '50% 88%', 'glyph pivot restored');
assert(animationLog.slice(mark).filter((a) => a.target === knight || knight.contains(a.target)).every((a) => a.cancelled || a.options.iterations !== Infinity), 'no piece loop survives clear');
await withTimeout(pin.clear(0), 300, 'pin clear is idempotent');

console.log('\n-- reduced motion: every tactic degrades and resolves --');
reducedMotion = true;
const quick = [
  ['pin', () => b().pin('b5', 'c6', 'e8', { kind: 'relative' })],
  ['skewer', () => b().skewer('b5', 'c6', 'e8')],
  ['xray', () => b().xray('b5', 'c6', 'e8')],
  ['fork', () => b().fork('f3', ['e5', 'g5'])],
  ['doubleCheck', () => b().doubleCheck('e8', ['b5', 'f3'])],
  ['discoveredAttack', () => b().discoveredAttack('f3', 'd1', 'd8')],
  ['hanging', () => b().hanging(['e5', 'c6'], { label: 'Loose' })],
  ['overloaded', () => b().overloaded('d8', ['c8', 'e8'])],
  ['trapped', () => b().trapped('b5')],
  ['matingNet', () => b().matingNet('e8')],
  ['backRank', () => b().backRank('b', { label: 'Back rank' })],
];
for (const [name, start] of quick) {
  const h = start();
  assert(total() > 0, `${name}: mounted`);
  await withTimeout(h.ready, 400, `${name}: reduced ready resolves at once`);
  await withTimeout(h.clear(), 600, `${name}: clear resolves`);
  assert(total() === 0, `${name}: removed`);
}
reducedMotion = false;

console.log('\n-- invalid input is a quiet no-op --');
for (const h of [b().pin('z9', 'c6', 'e8'), b().fork('f3', []), b().hanging([]), b().overloaded('d8', []), b().trapped('x1'), b().matingNet('k9')]) {
  await withTimeout(h.ready, 200, 'no-op ready resolves');
}
assert(total() === 0, 'nothing drawn for invalid squares');
await withTimeout(b().overloaded('d8', []).snap('c8'), 200, 'no-op snap resolves');
await withTimeout(b().matingNet('k9').cinch(), 200, 'no-op cinch resolves');

console.log('\n-- fork (full motion) --');
mount('r3kb1r/ppN2ppp/4qn2/8/8/8/PPP2PPP/R1B1KB1R b KQkq - 0 1');
await sleep(40);
const fk = b().fork('c7', ['e8', 'e6', 'a8'], { label: 'Fork' });
assert(plane('host').querySelectorAll('path').length >= 12, 'fork draws four strokes per filament');
await withTimeout(fk.ready, 4000, 'fork ready resolves');
assert(animatedOn(pieceEl('e6'), 'translate'), 'fork victims shudder on their real nodes');
assert(animationLog.some((a) => a.target === plane('host').parentElement && a.keyframes.some((k) => 'translate' in k)), 'impact micro-shake on the stage');
await fk.clear(0);
assert(total() === 0, 'fork cleared');

console.log('\n-- overloaded + snap --');
mount('6k1/5ppp/2n1q3/1B6/8/8/5PPP/4R1K1 w - - 0 1');
await sleep(40);
const ov = b().overloaded('e6', ['c6', 'e8'], { label: 'Overloaded' });
await withTimeout(ov.ready, 4000, 'overloaded ready resolves');
assert(plane('underlay').querySelectorAll('path[vector-effect="non-scaling-stroke"]').length >= 16, 'two tethers drawn as four half-cords');
await withTimeout(ov.snap('c6'), 3000, 'snap resolves');
await withTimeout(ov.snap('c6'), 200, 'snapping twice is harmless');
await ov.clear(0);
assert(total() === 0, 'overloaded cleared');

console.log('\n-- mating net + cinch --');
mount('7k/7R/5N2/8/8/8/5PPP/6K1 b - - 0 1');
await sleep(40);
const net = b().matingNet('h8', { cinch: true });
await withTimeout(net.ready, 6000, 'matingNet ready (with cinch) resolves');
assert(plane('underlay').querySelectorAll('line').length >= 2, 'attacker threads drawn from rook and knight');
await net.clear(0);
assert(total() === 0, 'matingNet cleared');

console.log('\n-- trapped computes its flights --');
mount('r2qkbnr/B1p2ppp/1pnp4/4p3/4P1b1/5N2/PPPP1PPP/RN1QKB1R w KQkq - 0 6');
await sleep(40);
reducedMotion = true;
const tr = b().trapped('a7');
const pockets = plane('underlay').querySelectorAll('g > g > rect').length;
assert(pockets === 2, `a7 bishop has two sealed exits (b8, b6) — got ${pockets}`);
await tr.clear(0);
reducedMotion = false;

console.log('\n-- autoTactics --');
mount('r3kb1r/ppN2ppp/4qn2/8/8/8/PPP2PPP/R1B1KB1R b KQkq - 0 1');
await sleep(40);
const auto = b().autoTactics({ side: 'w', limit: 2, force: true });
assert(auto.found.length === 2 && auto.found[0].type === 'fork', 'autoTactics shows the royal fork first');
await withTimeout(auto.ready, 5000, 'autoTactics ready resolves');
await auto.clear(0);
assert(total() === 0, 'autoTactics cleared');

console.log('\n-- playCinematic steps --');
mount('r1bqkbnr/ppp2ppp/2np4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 4');
await sleep(40);
reducedMotion = true;
const pb = ref.current.playCinematic([
  { type: 'pin', pinner: 'b5', pinned: 'c6', behind: 'e8' },
  { type: 'hanging', squares: 'e5' },
  { type: 'backRank', color: 'w' },
  { type: 'wait', ms: 20 },
]);
await withTimeout(pb.finished, 3000, 'script with tactics steps finishes');
assert(total() > 0, 'tactics steps persist after the script');
ref.current.clearCinematics();
assert(total() === 0, 'clearCinematics removed tactics');
reducedMotion = false;

console.log('\n-- black at the bottom --');
mount('r1bqkbnr/ppp2ppp/2np4/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 1 4', 'black');
await sleep(40);
const flip = b().pin('b5', 'c6', 'e8', { force: true });
const g = plane('underlay').querySelector('g[transform^="translate"]');
// b5 with black at the bottom sits at col 6, row 4 → centre (650, 450).
assert(g && g.getAttribute('transform').startsWith('translate(650 450)'), 'wire anchors at the orientation-correct pinner centre');
await flip.clear(0);

console.log('\n-- teardown --');
b().pin('b5', 'c6', 'e8');
b().hanging('e5');
b().backRank('b');
await sleep(30);
ref.current.clearCinematics();
assert(total() === 0, 'clearCinematics tears down stacked tactics');
root.unmount();
await sleep(80);
assert(liveAnimations === 0, `no stray WAAPI animations after clear + unmount (${liveAnimations})`);

if (failures > 0) {
  console.error(`\n${failures} tactics test(s) failed`);
  process.exit(1);
}
console.log('\ntactics tests passed');
process.exit(0);
