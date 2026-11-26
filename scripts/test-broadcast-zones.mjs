// jsdom test for the broadcast zone family: zone(), lockOn(), corridor(),
// candidates(), velvetStage(), coinDrop(), cordon() and their playCinematic steps.
//
//   CC_DIST=/path/to/private/build/index.js node scripts/test-broadcast-zones.mjs
//
// jsdom has no WAAPI, so HTMLElement.prototype.animate is a timed stub (same
// shape as scripts/test-cinematics.mjs). SVG elements have no animate() in
// jsdom, which exercises the library's "no WAAPI" fallbacks too.
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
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

let liveAnimations = 0;
const animationLog = [];
dom.window.HTMLElement.prototype.animate = function animate(keyframes, options) {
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
  liveAnimations += 1;
  let tid = null;
  if (iterations !== Infinity) {
    tid = setTimeout(() => {
      if (!settled) { settled = true; liveAnimations -= 1; resolveFinished(); }
    }, duration + delay);
  }
  return {
    finished, onfinish: null, oncancel: null,
    addEventListener() {}, removeEventListener() {},
    cancel() {
      record.cancelled = true;
      if (!settled) {
        settled = true;
        liveAnimations -= 1;
        if (tid !== null) clearTimeout(tid);
        rejectFinished(new Error('AbortError'));
      }
    },
  };
};

const define = (name, value) => {
  try { Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); }
  catch { globalThis[name] = value; }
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
function assert(cond, label) {
  if (cond) console.log(`  ok  ${label}`);
  else { failures += 1; console.error(`FAIL  ${label}`); }
}
async function resolvesWithin(promise, ms, label) {
  const done = await Promise.race([promise.then(() => true), sleep(ms).then(() => false)]);
  assert(done, label);
}

const FEN = 'r1bq1rk1/2p1bppp/p1np1n2/1p2p3/4P3/1BP2N1P/PP1P1PP1/RNBQR1K1 b - - 0 9';
const container = document.getElementById('root');
const root = createRoot(container);
const ref = React.createRef();
const render = (props = {}) => flushSync(() => root.render(React.createElement(ChessiroCanvas, {
  ref, position: FEN, interactive: false, ...props,
})));
render();
await sleep(60);

const host = () => container.querySelector('[data-broadcast-host]');
const under = () => container.querySelector('[data-broadcast-underlay]');
const hud = () => container.querySelector('[data-broadcast-hud]');
const inHost = (sel) => host().querySelectorAll(sel).length;
const inUnder = (sel) => under().querySelectorAll(sel).length;
const empty = () => host().childElementCount === 0 && under().childElementCount === 0 && hud().childElementCount === 0;

assert(host() && under() && hud(), 'three broadcast planes exist');
const b = ref.current.broadcast;
for (const fn of ['zone', 'clearZone', 'lockOn', 'corridor', 'candidates', 'velvetStage', 'coinDrop', 'cordon']) {
  assert(typeof b[fn] === 'function', `broadcast.${fn} exists`);
}
const allText = () => host().textContent + under().textContent;
const BANNED = /#2ee8d2|#46b8ff|#ff3b5f|46, 232, 210|70, 184, 255|monospace/i;
const noTech = (label) => {
  const html = host().innerHTML + under().innerHTML;
  assert(!BANNED.test(html), `${label}: no HUD teal/blue/monospace in the markup`);
};

console.log('\n-- zone: planes, geometry, plaque --');
{
  const z = b.zone(['f7', 'g7', 'h7', 'g8', 'f8'], { label: 'Kingside attack', durationMs: 300 });
  assert(inHost('[data-broadcast-effect="zone"]') === 1, 'zone root (spark + plaque) mounted in the host');
  assert(inUnder('[data-broadcast-effect="zone-light"]') === 1, 'zone inlay + light mounted in the underlay (below pieces)');
  assert(inUnder('[data-zone-loop]') === 1, 'one island, no holes → one inlaid loop');
  assert(inUnder('[data-zone-mount]') === 5, 'gilt mounts on each convex corner of the L-shape (5)');
  assert(under().querySelector('[data-zone-fill]')?.getAttribute('data-zone-fill') === '1', 'light clip covers one loop');
  assert(host().textContent.includes('Kingside attack'), 'plaque text rendered');
  assert(!/F7–H8|f7 – h8/.test(allText()), 'no coordinate readout by default');
  assert(under().querySelector('linearGradient') !== null, 'gold leaf uses a brushed-metal gradient');
  noTech('zone');
  await resolvesWithin(z.ready, 2500, 'zone entrance resolves');
  assert(z.squares.length === 5, 'handle reports its squares');

  console.log('\n-- zone: update() morph --');
  await resolvesWithin(z.update(['a1', 'c1', 'e1'], 'Back rank'), 2500, 'update() resolves');
  await sleep(500);
  assert(inUnder('[data-zone-loop]') === 3, 'three islands → three loops after the old leaf lifted');
  assert(inUnder('[data-zone-mount]') === 12, 'three single squares → twelve mounts');
  assert(host().textContent.includes('Back rank'), 'update() replaced the plaque');
  await resolvesWithin(z.update(['d4', 'e4', 'f4', 'd5', 'f5', 'd6', 'e6', 'f6']), 2500, 'ring update resolves');
  await sleep(500);
  assert(inUnder('[data-zone-loop]') === 2, 'ring with a hole → outer loop + hole loop');
  assert(inUnder('[data-zone-mount]') === 4, 'mounts only on the outer loop');
  assert(inUnder('[data-zone-fill]') === 1 && under().querySelector('[data-zone-fill]').getAttribute('data-zone-fill') === '2', 'light clip uses both loops (evenodd hole)');
  await resolvesWithin(z.flash(), 2000, 'flash() resolves');
  await resolvesWithin(z.setLabel(null), 1000, 'setLabel(null) resolves');
  assert(!host().textContent.includes('Back'), 'plaque removed');
  await resolvesWithin(z.clear(200), 1500, 'handle.clear() resolves');
  assert(empty(), 'handle.clear() removed every zone node');
  await resolvesWithin(z.update(['a1']), 200, 'update() after clear is a no-op');
  assert(empty(), 'cleared handle stays inert');
}

console.log('\n-- zone: styles, readout, id morph, clearZone --');
{
  const z1 = b.zone(['a1'], { id: 'main', style: 'mounts', durationMs: 200 });
  assert(inUnder('[data-zone-mount]') === 4 && inUnder('[data-zone-loop]') === 0 && inUnder('[data-zone-fill]') === 0, "style 'mounts' draws mounts only");
  const z2 = b.zone(['b2', 'c2'], { id: 'main' });
  assert(z1 === z2, 'same id returns the live handle');
  await resolvesWithin(z2.ready, 2000, 'id re-use morph resolves');
  assert(z2.squares.join() === 'b2,c2', 'id re-use morphed the squares');
  const f = b.zone(['h8'], { style: 'fill', durationMs: 200 });
  assert(inUnder('[data-zone-fill]') === 1, "style 'fill' adds only light");
  const o = b.zone(['h1'], { style: 'outline', durationMs: 200 });
  assert(inUnder('[data-zone-loop]') === 1, "style 'outline' inlays a frame");
  const legacy = b.zone(['a8'], { style: 'mounts', durationMs: 200 });
  const r = b.zone(['c3', 'd3'], { readout: true, label: 'Range', durationMs: 200 });
  assert(host().textContent.includes('c3 – d3'), 'readout engraves the square range on the plaque');
  await resolvesWithin(b.clearZone('main', 0), 500, 'clearZone(id) resolves');
  assert(inUnder('[data-zone-fill]') >= 1 && inUnder('[data-zone-loop]') >= 1, 'other zones survive clearZone(id)');
  await resolvesWithin(b.clearZone(undefined, 0), 500, 'clearZone() resolves');
  assert(empty(), 'clearZone() removed every zone');
  void f; void o; void legacy; void r;
  const none = b.zone([], {});
  await resolvesWithin(none.clear(), 100, 'empty zone is inert');
  assert(empty(), 'empty zone mounts nothing');
}

console.log('\n-- lockOn (spotlight) --');
{
  const lock = b.lockOn('f7', { label: 'Weak point', durationMs: 300 });
  assert(inHost('[data-broadcast-effect="lock-on"]') === 1, 'beam + shade mounted in the host');
  assert(inUnder('[data-broadcast-effect="lock-on-light"]') === 1, 'pool of light mounted in the underlay');
  assert(inHost('[data-lock-veil]') === 1 && inHost('[data-lock-beam]') === 1 && inUnder('[data-lock-pool]') === 1, 'veil, beam and pool present');
  assert(host().textContent.includes('Weak point'), 'plaque rendered');
  assert(!host().textContent.includes('LOCK'), 'no LOCK chip');
  noTech('lockOn');
  await resolvesWithin(lock.ready, 2000, 'light settles');
  const tgt = host().querySelector('[data-lock-target]');
  assert(tgt.style.transform === 'translate(500%, 100%)', `light aimed at f7 (white) — ${tgt.style.transform}`);
  await resolvesWithin(lock.retarget('g8'), 2000, 'retarget resolves');
  assert(lock.square === 'g8' && tgt.style.transform === 'translate(600%, 0%)', 'retarget swung the light to g8');
  await resolvesWithin(lock.setLabel('King'), 1000, 'setLabel resolves');
  assert(host().textContent.includes('King') && !host().textContent.includes('Weak'), 'plaque replaced');
  await resolvesWithin(lock.clear(150), 1500, 'lock clear resolves');
  assert(empty(), 'lock clear removed everything');
}

console.log('\n-- corridor (raking light) --');
{
  const lane = b.corridor('b3', 'g8', { label: 'Long diagonal', durationMs: 300 });
  assert(lane.squares.join() === 'b3,c4,d5,e6,f7,g8', 'diagonal squares from → to inclusive');
  assert(inUnder('[data-corridor-cell]') === 6, 'one heated plate per square (underlay)');
  assert(inHost('[data-broadcast-effect="corridor"]') === 1, 'the rake of light rides in the host');
  assert(host().textContent.includes('Long diagonal'), 'plaque rendered');
  noTech('corridor');
  await resolvesWithin(lane.ready, 2500, 'rake resolves');
  await resolvesWithin(lane.replay(), 2500, 'replay resolves');
  assert(b.corridor('e1', 'e8').squares.length === 8, 'file corridor covers the whole file');
  assert(b.corridor('a1', 'c2').squares.length === 3, 'non-aligned corridor falls back to a stepped line');
  await resolvesWithin(lane.clear(150), 1500, 'corridor clear resolves');
  b.clear();
  assert(empty(), 'corridors removed');
}

console.log('\n-- candidates (pen strokes) --');
{
  const fan = b.candidates('c6', [
    { to: 'a5', label: 'A', detail: '+0.21' },
    { to: 'b8', label: 'B', tone: 'sage' },
    { to: 'd4', detail: '+0.94' },
    { to: 'c6', label: 'self — ignored' },
  ], { durationMs: 200, staggerMs: 50 });
  assert(inHost('[data-candidate-arc]') === 3, 'one stroke per valid target');
  assert(inHost('[data-candidate-tag]') === 3, 'one engraved tag per labelled target');
  assert(host().querySelectorAll('mask').length === 3, 'each stroke is revealed by a pen mask');
  assert(host().textContent.includes('+0.21') && host().textContent.includes('+0.94'), 'detail text rendered');
  noTech('candidates');
  await resolvesWithin(fan.ready, 2500, 'fan resolves');
  fan.highlight(1);
  const arcs = [...host().querySelectorAll('[data-candidate-arc]')];
  assert(arcs[1].style.opacity === '1' && Number(arcs[0].style.opacity) < 0.3, 'highlight(1) brightens one and quietens the rest');
  fan.highlight(null);
  assert(Number(arcs[0].style.opacity) > 0.9 && Number(arcs[2].style.opacity) < 1, 'highlight(null) restores ranked emphasis');
  await resolvesWithin(fan.clear(150), 1500, 'fan clear resolves');
  assert(empty(), 'fan clear removed everything');
}

console.log('\n-- velvetStage --');
{
  const st = b.velvetStage(['f6', 'g6', 'h6', 'f7', 'g7', 'h7'], { label: 'The storm', durationMs: 200 });
  assert(inHost('[data-broadcast-effect="velvet-stage"]') === 1 && inHost('[data-stage-veil]') === 1, 'velvet shade in the host');
  assert(inUnder('[data-broadcast-effect="velvet-stage-lamp"]') === 1, 'lamp + lip in the underlay');
  const clip = host().querySelector('[data-stage-veil]').style.clipPath;
  assert(clip.startsWith('polygon(evenodd, 0% 0%, 100% 0%'), 'shade covers the board except the stage');
  assert(host().textContent.includes('The storm'), 'plaque rendered');
  await resolvesWithin(st.ready, 2000, 'stage rises');
  await resolvesWithin(st.update(['d4', 'e4'], null), 2000, 'stage update resolves');
  assert(st.squares.join() === 'd4,e4' && inHost('[data-stage-veil]') === 1, 'one stage after update');
  await resolvesWithin(st.clear(100), 1000, 'stage clear resolves');
  assert(empty(), 'stage removed');
}

console.log('\n-- coinDrop --');
{
  const c = b.coinDrop(['d5', 'e4', 'g4', 'h5'], { staggerMs: 20 });
  assert(inHost('[data-coin]') === 4, 'one coin per square');
  assert(host().textContent.replace(/\s/g, '') === '1234', 'coins are numbered in order');
  const e4 = host().querySelector('[data-coin="e4"]');
  const d5 = host().querySelector('[data-coin="d5"]');
  assert(e4.style.transform === 'translate(478%, 478%)', `occupied e4 coin tucked into the corner — ${e4.style.transform}`);
  assert(d5.style.transform === 'translate(350%, 350%)', `empty d5 coin centred — ${d5.style.transform}`);
  await resolvesWithin(c.ready, 3000, 'coins settle');
  await resolvesWithin(c.add(['d4', 'd5']), 3000, 'add() resolves');
  assert(inHost('[data-coin]') === 5 && c.squares.length === 5, 'add() skips squares that already hold a coin');
  await resolvesWithin(c.remove('g4'), 1500, 'remove() resolves');
  assert(inHost('[data-coin]') === 4 && !c.squares.includes('g4'), 'remove() flicked one coin away');
  await resolvesWithin(c.clear(100), 1000, 'coins clear');
  assert(empty(), 'coins removed');
}

console.log('\n-- cordon --');
{
  const c = b.cordon(['g4', 'h4', 'g5', 'h5'], { label: 'Off limits', durationMs: 300 });
  assert(inHost('[data-cordon-post]') === 4, 'a post at each corner of a 2×2 block');
  assert(inHost('[data-cordon-rope]') === 4, 'rope runs between consecutive posts');
  assert(host().textContent.includes('Off limits'), 'plaque hung from the rope');
  await resolvesWithin(c.ready, 3000, 'rope settles');
  const long = b.cordon(['a1', 'b1', 'c1', 'd1', 'e1', 'f1'], { durationMs: 200 });
  assert(inHost('[data-cordon-post]') === 4 + 8, 'long edges get intermediate posts');
  await resolvesWithin(Promise.all([c.clear(100), long.clear(100)]), 1000, 'cordons clear');
  assert(empty(), 'cordons removed');
}

console.log('\n-- broadcast.clear() / clearCinematics() --');
{
  const all = () => [
    b.zone(['f7', 'g7'], { label: 'Z' }),
    b.lockOn('e5'),
    b.corridor('a1', 'a8', { label: 'A-file' }),
    b.candidates('f3', [{ to: 'g5', label: 'NG5' }]),
    b.velvetStage(['d4', 'e4']),
    b.coinDrop(['a3']),
    b.cordon(['h3']),
  ];
  let hs = all();
  assert(host().childElementCount === 7 && under().childElementCount === 6, `all seven effects mounted (${host().childElementCount}/${under().childElementCount})`);
  b.clear();
  assert(empty(), 'broadcast.clear() removed every node');
  await resolvesWithin(Promise.all(hs.map((h) => h.ready)), 3000, 'pending entrances resolve after broadcast.clear()');
  await resolvesWithin(Promise.all(hs.map((h) => h.clear())), 300, 'clear() on torn-down handles resolves');
  hs = all();
  ref.current.clearCinematics();
  assert(empty(), 'clearCinematics() removed every node');
  await sleep(30);
  assert(liveAnimations === 0, `no live animations after teardown (${liveAnimations})`);
}

console.log('\n-- playCinematic steps --');
{
  const p = ref.current.playCinematic([
    { type: 'zone', squares: ['f7', 'g7', 'h7'], options: { id: 's', label: 'Step zone', durationMs: 200 } },
    { type: 'zone', squares: ['e5', 'f7'], options: { id: 's', durationMs: 200 } },
    { type: 'lockOn', square: 'f7', options: { durationMs: 200 } },
    { type: 'corridor', from: 'b3', to: 'g8', options: { durationMs: 200 } },
    { type: 'candidates', from: 'f3', targets: [{ to: 'g5', label: 'A' }, { to: 'e5', label: 'B' }], options: { durationMs: 150 } },
    { type: 'velvetStage', squares: ['a1', 'b1'], options: { durationMs: 150 } },
    { type: 'coinDrop', squares: ['c3', 'c4'], options: { staggerMs: 10 } },
    { type: 'cordon', squares: ['h3'], options: { durationMs: 200 } },
  ], { force: true });
  await resolvesWithin(p.finished, 8000, 'script with every zones step finishes');
  assert(inHost('[data-broadcast-effect="zone"]') === 1, 'zone steps with one id share one zone');
  await sleep(400);
  assert(inUnder('[data-zone-loop]') === 2, 'morph step re-inlaid two islands');
  assert(inHost('[data-lock-beam]') === 1 && inUnder('[data-corridor-cell]') === 6 && inHost('[data-candidate-arc]') === 2, 'persistent step effects stay mounted');
  assert(inHost('[data-stage-veil]') === 1 && inHost('[data-coin]') === 2 && inHost('[data-cordon-post]') === 4, 'new zone-family steps stay mounted');
  const p2 = ref.current.playCinematic([{ type: 'zoneClear', id: 's', durationMs: 50 }]);
  await resolvesWithin(p2.finished, 1500, 'zoneClear step finishes');
  assert(inHost('[data-broadcast-effect="zone"]') === 0, 'zoneClear step removed the zone');
  p.cancel();
  ref.current.clearCinematics();
  assert(empty(), 'script cancel + clearCinematics removed everything');
}

console.log('\n-- reduced motion --');
{
  reducedMotion = true;
  const before = animationLog.length;
  const z = b.zone(['f7', 'g7'], { label: 'Reduced' });
  const l = b.lockOn('g8', { label: 'Reduced' });
  const c = b.corridor('e1', 'e8');
  const f = b.candidates('c6', [{ to: 'a5', label: 'A' }]);
  const st = b.velvetStage(['d4']);
  const co = b.coinDrop(['a3', 'b3']);
  const cd = b.cordon(['h3']);
  const t0 = Date.now();
  const lap = (p) => p.then(() => Date.now() - t0);
  const laps = await Promise.race([Promise.all([z.ready, l.ready, c.ready, f.ready, st.ready, co.ready, cd.ready].map(lap)), sleep(1500).then(() => null)]);
  assert(laps && Math.max(...laps) < 450, `reduced-motion entrances resolve quickly (${laps ? laps.join('/') : 'timeout'} ms)`);
  assert(host().textContent.includes('Reduced'), 'reduced motion still shows plaques (information, not motion)');
  const infinite = animationLog.slice(before).filter((r) => r.options?.iterations === Infinity);
  assert(infinite.length === 0, 'reduced motion starts no idle loops');
  await resolvesWithin(z.flash(), 100, 'reduced flash resolves');
  await resolvesWithin(Promise.all([z.clear(), l.clear(), c.clear(), f.clear(), st.clear(), co.clear(), cd.clear()]), 800, 'reduced-motion clears resolve');
  assert(empty(), 'reduced-motion effects removed');
  const forced = b.zone(['a1'], { force: true, durationMs: 200 });
  assert(animationLog.slice(before).some((r) => r.options?.iterations === Infinity), 'force plays the full animation');
  await forced.clear(0);
  reducedMotion = false;
}

console.log('\n-- black orientation --');
{
  render({ orientation: 'black' });
  await sleep(30);
  const z = b.zone(['a1'], { style: 'mounts', durationMs: 100 });
  const tl = under().querySelector('[data-zone-mount]');
  assert(tl.style.transform === 'translate(706%, 6%)', `a1 sits top-right with black at the bottom — ${tl.style.transform}`);
  const l = b.lockOn('a1', { durationMs: 100 });
  assert(host().querySelector('[data-lock-target]').style.transform === 'translate(700%, 0%)', 'spotlight mirrored for black');
  const c = b.corridor('a1', 'a3');
  const cells = [...under().querySelectorAll('[data-corridor-cell]')].map((e) => e.style.transform);
  assert(cells.join('|') === 'translate(700%, 0%)|translate(700%, 100%)|translate(700%, 200%)', 'corridor plates mirrored for black');
  const co = b.coinDrop(['a3']);
  assert(host().querySelector('[data-coin]').style.transform === 'translate(750%, 250%)', 'coin mirrored for black');
  await Promise.all([z.clear(0), l.clear(0), c.clear(0), co.clear(0)]);
  render({ orientation: 'white' });
  await sleep(30);
  const zw = b.zone(['a1'], { style: 'mounts', durationMs: 100 });
  assert(under().querySelector('[data-zone-mount]').style.transform === 'translate(6%, 706%)', 'a1 bottom-left again with white at the bottom');
  await zw.clear(0);
}

console.log('\n-- unmount --');
{
  b.zone(['d4', 'e4']);
  b.lockOn('d5');
  b.cordon(['a3']);
  root.unmount();
  await sleep(50);
  ref.current?.clearCinematics?.();
}

if (failures > 0) {
  console.error(`\n${failures} broadcast zones test(s) failed`);
  process.exit(1);
}
console.log('\nbroadcast zones tests passed');
process.exit(0);
