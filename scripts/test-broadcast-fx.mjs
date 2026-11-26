// jsdom smoke test for the broadcast FX effects: hologram.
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

const React = (await import('react')).default;
const { createRoot } = await import('react-dom/client');
const { flushSync } = await import('react-dom');
const { ChessiroCanvas } = await import(process.env.CC_DIST ?? '../dist/index.js');
// The toolkit ships in the opt-in `broadcast` entry next to index.js.
const { enableBroadcast } = await import((process.env.CC_DIST ?? '../dist/index.js').replace(/index\.js$/, 'broadcast.js'));
enableBroadcast();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let failures = 0;
function assert(cond, label) {
  if (cond) {
    console.log(`  ok  ${label}`);
  } else {
    failures += 1;
    console.error(`FAIL  ${label}`);
  }
}
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise.then(() => true),
    sleep(ms).then(() => false),
  ]).then((done) => assert(done, label));
}

async function waitFor(predicate, ms, label) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (predicate()) { assert(true, label); return; }
    await sleep(20);
  }
  assert(predicate(), label);
}


const container = document.getElementById('root');
const root = createRoot(container);
const ref = React.createRef();

const POS = 'rnbqkbnr/pppppppp/8/8/4P3/5N2/PPPP1PPP/RNBQKB1R';
const mount = (orientation = 'white') => flushSync(() => root.render(React.createElement(ChessiroCanvas, {
  ref, position: POS, orientation, interactive: false, showAnimations: false,
})));
mount();
await sleep(80);
assert(!!ref.current, 'board ref attached');

const host = () => container.querySelector('[data-broadcast-host]');
const under = () => container.querySelector('[data-broadcast-underlay]');
const hud = () => container.querySelector('[data-broadcast-hud]');
const planeCounts = () => ({ host: host().childElementCount, under: under().childElementCount, hud: hud().childElementCount });
const allEmpty = () => { const c = planeCounts(); return c.host === 0 && c.under === 0 && c.hud === 0; };
const b = () => ref.current.broadcast;

console.log('\n-- hologram --');
{
  const log0 = animationLog.length;
  const h = b().hologram('f3', { label: 'KNIGHT F3', stats: ['MOBILITY 5', 'EVAL +0.4'] });
  assert(typeof h.clear === 'function' && typeof h.setText === 'function' && h.ready instanceof Promise, 'hologram handle shape');
  await sleep(30);
  const c = planeCounts();
  assert(c.host > 0, 'hologram mounts in the overlay host');
  assert(c.under > 0, 'hologram emitter pad mounts in the underlay');
  assert(c.hud === 0, 'hologram does not touch the HUD');
  assert(host().textContent.includes('KNIGHT F3') && host().textContent.includes('EVAL +0.4'), 'hologram renders label and stats');
  assert(host().querySelector('img, svg') !== null, 'hologram carries the piece visual');
  assert(animationLog.slice(log0).some((r) => r.options?.iterations === Infinity), 'hologram starts looping animations (turntable)');
  await withTimeout(h.ready, 3000, 'hologram entrance resolved');
  h.setText('BISHOP B3', ['PRESSURE f7']);
  await sleep(1200);
  assert(host().textContent.includes('BISHOP B3') && !host().textContent.includes('KNIGHT F3'), 'setText swaps label');
  await withTimeout(h.clear(), 3000, 'hologram clear resolved');
  assert(allEmpty(), 'hologram clear removed every node');
  await withTimeout(h.clear(), 500, 'second clear is idempotent');
  await sleep(40);
  assert(liveAnimations === 0, 'no live animations after hologram clear');

  const h2 = b().hologram('d4', { piece: 'wQ', color: '#ffb000', cone: false });
  await sleep(30);
  assert(host().querySelector('img') !== null, 'hologram on empty square with piece option renders');
  await withTimeout(h2.clear(0), 500, 'clear(0) resolves');
  assert(allEmpty(), 'clear(0) removes immediately');

  const h3 = b().hologram('d4');
  await withTimeout(h3.ready, 1000, 'hologram on empty square without piece still resolves');
  await withTimeout(h3.clear(0), 500, 'no-op hologram clears');
  const h4 = b().hologram('zz', { force: false });
  await withTimeout(h4.clear(0), 500, 'invalid square hologram is a safe no-op');
  assert(allEmpty(), 'nothing left from no-op holograms');
}

console.log('\n-- scripted steps --');
{
  const pb = ref.current.playCinematic([
    { type: 'hologram', square: 'f3', options: { label: 'SCRIPT' } },
    { type: 'wait', ms: 50 },
  ]);
  await sleep(60);
  assert(host().childElementCount > 0, 'hologram step mounted without blocking the script');
  await withTimeout(pb.finished, 8000, 'script finished (persistent steps did not block)');
  assert(planeCounts().host > 0, 'hologram persists after the script until cleared');
  ref.current.clearCinematics();
  await sleep(40);
  assert(allEmpty(), 'clearCinematics removed the scripted hologram');
  assert(liveAnimations === 0, 'no live animations after clearCinematics');

  const pb2 = ref.current.playCinematic([
    { type: 'hologram', square: 'e4' },
    { type: 'wait', ms: 5000 },
  ]);
  await sleep(100);
  pb2.cancel();
  await sleep(60);
  assert(allEmpty(), 'cancel() removed the hologram');
  assert(liveAnimations === 0, 'cancel() left no animations');
}

console.log('\n-- black orientation --');
{
  const snapshot = async (orientation) => {
    mount(orientation);
    await sleep(30);
    const h = b().hologram('f3', { label: 'X' });
    await sleep(30);
    const html = host().innerHTML + '|' + under().innerHTML;
    await h.clear(0);
    return html;
  };
  const w = await snapshot('white');
  const k = await snapshot('black');
  assert(w !== k, 'hologram lands on a different visual square when black is at the bottom');
  assert(k.length > 100, 'black-orientation hologram renders');
  mount('white');
}

console.log('\n-- reduced motion --');
{
  reducedMotion = true;
  const log0 = animationLog.length;
  const h = b().hologram('f3', { label: 'STATIC' });
  await withTimeout(h.ready, 1500, 'reduced hologram entrance resolved');
  assert(host().textContent.includes('STATIC'), 'reduced hologram still shows text');
  assert(!animationLog.slice(log0).some((x) => x.options?.iterations === Infinity), 'reduced hologram starts no loops');
  await withTimeout(h.clear(), 1500, 'reduced hologram cleared');
  assert(allEmpty(), 'reduced hologram removed');


  // force plays the full effect again.
  const log1 = animationLog.length;
  const f = b().hologram('f3', { force: true });
  await sleep(30);
  assert(animationLog.slice(log1).some((x) => x.options?.iterations === Infinity), 'force overrides reduced motion');
  await withTimeout(f.clear(0), 300, 'forced hologram cleared');
  reducedMotion = false;
}

console.log('\n-- unmount safety --');
{
  const h = b().hologram('f3');
  await sleep(30);
  root.unmount();
  await sleep(100);
  await withTimeout(h.clear(0), 500, 'hologram clear after unmount resolves');
}

if (failures > 0) {
  console.error(`\n${failures} broadcast fx test(s) failed`);
  process.exit(1);
}
console.log('\nbroadcast fx tests passed');
