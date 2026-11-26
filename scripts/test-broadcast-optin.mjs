// Opt-in contract for the broadcast toolkit: the main entry ships none of it,
// boards degrade cleanly until `enableBroadcast()` runs, and then it works.
// jsdom has no WAAPI, so HTMLElement.prototype.animate is patched with a
// timed stub whose `finished` promise resolves after duration + delay and
// rejects on cancel — mirroring the real API surface the library relies on.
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


import fs from 'node:fs';
import nodePath from 'node:path';
import { fileURLToPath } from 'node:url';

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const entry = process.env.CC_DIST ?? fileURLToPath(new URL('../dist/index.js', import.meta.url));
const { ChessiroCanvas } = await import(entry);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`  ok  ${label}`);
  else { failures += 1; console.error(`FAIL  ${label}`); }
}

// ── Static: nothing from the toolkit is reachable from the main entry ──
console.log('\n-- bundle split --');
const distDir = nodePath.dirname(entry);
const seen = new Set();
const walk = (file) => {
  if (seen.has(file)) return;
  seen.add(file);
  const code = fs.readFileSync(nodePath.join(distDir, file), 'utf8');
  for (const m of code.matchAll(/from\s*['"]\.\/([^'"]+)['"]/g)) walk(m[1]);
  for (const m of code.matchAll(/import\(\s*['"]\.\/([^'"]+)['"]\s*\)/g)) walk(m[1]);
};
walk(nodePath.basename(entry));
const mainCode = Array.from(seen).map((f) => fs.readFileSync(nodePath.join(distDir, f), 'utf8')).join('\n');
assert(!seen.has('broadcast.js'), 'main entry never imports broadcast.js');
for (const marker of ['--cc3d-pitch', 'ZEITNOT', 'REPLAY', 'data-cc3d-slab', 'data-zone-bracket', 'data-lock-reticle']) {
  assert(!mainCode.includes(marker), `main-entry graph has no toolkit marker "${marker}"`);
}
const mainBytes = Array.from(seen).reduce((n, f) => n + fs.statSync(nodePath.join(distDir, f)).size, 0);
console.log(`  (main entry graph: ${seen.size} files, ${(mainBytes / 1024).toFixed(1)} KB minified)`);

// ── Runtime: before enableBroadcast() ──
console.log('\n-- without the toolkit --');
const warnings = [];
const origWarn = console.warn;
console.warn = (...args) => { warnings.push(args.join(' ')); };

const container = document.getElementById('root');
const root = createRoot(container);
const ref = React.createRef();
flushSync(() => root.render(React.createElement(ChessiroCanvas, {
  ref, position: 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R', interactive: false, showAnimations: false,
})));
await sleep(60);
const board = ref.current;
const host = container.querySelector('[data-broadcast-host]');
const hud = container.querySelector('[data-broadcast-hud]');
assert(host && hud && host.childElementCount === 0 && hud.childElementCount === 0, 'host planes exist and are empty');

let err = null;
try { void board.broadcast; } catch (e) { err = e; }
assert(err && /enableBroadcast/.test(err.message), 'ref.broadcast throws a descriptive error naming enableBroadcast()');

await board.camera.stage3d();
const rootEl = container.querySelector('[data-cc-stage]')?.parentElement;
assert(rootEl && !rootEl.hasAttribute('data-cc3d'), 'camera.stage3d() is a no-op without the toolkit');
await board.camera.flat();
await board.camera.orbit();
await board.camera.flip3d();
assert(true, 'flat/orbit/flip3d resolve without the toolkit');

let called = false;
const pb = board.playCinematic([
  { type: 'zone', squares: ['f7', 'g7'] },
  { type: 'corridor', from: 'e2', to: 'e7' },
  { type: 'call', fn: () => { called = true; } },
]);
await Promise.race([pb.finished, sleep(1000)]);
assert(called, 'playCinematic skips broadcast steps and keeps going');
assert(warnings.length === 1 && /enableBroadcast/.test(warnings[0]), 'one console warning explains how to enable it');
board.clearCinematics();
assert(true, 'clearCinematics is safe without the toolkit');
console.warn = origWarn;

// ── After enableBroadcast() ──
console.log('\n-- with the toolkit --');
const { enableBroadcast, isBroadcastEnabled } = await import(entry.replace(/index\.js$/, 'broadcast.js'));
assert(!isBroadcastEnabled(), 'isBroadcastEnabled() is false before enabling');
enableBroadcast();
enableBroadcast();
assert(isBroadcastEnabled(), 'enableBroadcast() installs the toolkit (idempotent)');
const z = board.broadcast.zone(['f7', 'g7', 'h7'], { label: 'KINGSIDE' });
await sleep(20);
const nodes = host.childElementCount + hud.childElementCount + container.querySelector('[data-broadcast-underlay]').childElementCount;
assert(nodes > 0, 'an already-mounted board picks the toolkit up on first use');
await z.clear(0);
await board.camera.stage3d({ durationMs: 0 });
assert(rootEl.hasAttribute('data-cc3d'), 'camera.stage3d() stages the board once enabled');
board.clearCinematics();
assert(!rootEl.hasAttribute('data-cc3d'), 'clearCinematics() returns the board to 2D');

flushSync(() => root.render(null));
await sleep(20);

if (failures > 0) {
  console.error(`\n${failures} broadcast opt-in test(s) failed`);
  process.exit(1);
}
console.log('\nbroadcast opt-in tests passed');
process.exit(0);
