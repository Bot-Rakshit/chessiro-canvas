// broadcast.coinDrop(): counting coins.
//
// A gold coin falls onto each square in turn: it arrives from above (large,
// its contact shadow small and faint), lands with a quick rebound and a puff
// of dust, then wobbles flat like a spun coin settling — the tilt precesses
// faster and faster as it dies away. When the last coin is down a glint
// ripples across them all. remove() flicks one coin off the board.
//
// Coins sit in the host plane. On an occupied square the coin is smaller and
// tucked into the square's lower corner so the piece stays readable.

import type { CoinDropHandle, CoinDropOptions, Square } from '../../types';
import { divEl, docOf, isSquare, squareColRow, SQ, type BroadcastContext } from '../context';
import { EASE_IN, alpha, at, createLife, effectRoot, round, unitBox, validSquares } from './zones-kit';
import { SERIF, metalFor, sparkBurst, type Metal } from './gilt';

const inert = (): CoinDropHandle => ({
  ready: Promise.resolve(),
  squares: [],
  add: () => Promise.resolve(),
  remove: () => Promise.resolve(),
  clear: () => Promise.resolve(),
});

/** Gravity: slow to leave, fast to arrive (matches the cinematic slam). */
const EASE_GRAVITY = 'cubic-bezier(0.45, 0, 0.9, 0.55)';

/** Euler's-disk settle: tilt precessing faster as its amplitude dies. */
function wobbleFrames(seed: number): Keyframe[] {
  const K = 22;
  const frames: Keyframe[] = [];
  const phase0 = seed * 1.7;
  for (let k = 0; k <= K; k++) {
    const t = k / K;
    const amp = 24 * Math.pow(1 - t, 1.5);
    const phi = phase0 + Math.PI * 2 * (1.4 * t + 2.6 * t * t);
    frames.push({
      offset: t,
      transform: `rotateX(${round(amp * Math.cos(phi))}deg) rotateY(${round(amp * Math.sin(phi))}deg)`,
    });
  }
  return frames;
}

interface Coin {
  sq: Square;
  wrap: HTMLDivElement;
  body: HTMLDivElement;
  face: HTMLDivElement;
  shadow: HTMLDivElement;
  glint: HTMLDivElement;
  x: number;
  y: number;
}

export function coinDrop(ctx: BroadcastContext, squaresIn: Square[], options: CoinDropOptions = {}): CoinDropHandle {
  const doc = docOf(ctx);
  const host = ctx.host();
  const first = validSquares(squaresIn);
  if (!doc || !host || first.length === 0) return inert();

  const life = createLife(ctx);
  const { scope } = life;
  const reduced = ctx.reduced(options.force);
  const m: Metal = metalFor(options.tone);
  const stagger = Math.max(0, options.staggerMs ?? 90);
  const size = Math.max(0.15, Math.min(0.9, options.size ?? 0.4));
  const numbered = options.numbered !== false;
  const asWhite = ctx.asWhite();

  const root = effectRoot(doc, 'coin-drop');
  scope.mount(host, root);

  const coins = new Map<Square, Coin>();
  let count = 0;
  let cleared = false;

  const makeCoin = (sq: Square, n: number): Coin => {
    const occupied = ctx.pieces().has(sq);
    const [c, r] = squareColRow(sq, asWhite);
    const s = occupied ? Math.min(size, 0.3) : size;
    const x = c * SQ + (occupied ? SQ * 0.78 : SQ / 2);
    const y = r * SQ + (occupied ? SQ * 0.78 : SQ / 2);
    const diam = round(s * 12.5); // cqw
    const wrap = unitBox(doc, { transform: at(x, y) });
    wrap.setAttribute('data-coin', sq);
    const shadow = divEl(doc, {
      position: 'absolute',
      left: `${round(-diam / 2)}cqw`,
      top: `${round(-diam / 2)}cqw`,
      width: `${diam}cqw`,
      height: `${diam}cqw`,
      borderRadius: '50%',
      background: 'radial-gradient(circle closest-side, rgba(16, 10, 4, 0.6) 0%, rgba(16, 10, 4, 0.42) 62%, rgba(16, 10, 4, 0) 100%)',
      transform: 'translate(0.18cqw, 0.3cqw) scale(1.08)',
      willChange: 'transform, opacity',
    });
    const body = divEl(doc, {
      position: 'absolute',
      perspective: `${round(diam * 3)}cqw`,
      left: `${round(-diam / 2)}cqw`,
      top: `${round(-diam / 2)}cqw`,
      width: `${diam}cqw`,
      height: `${diam}cqw`,
      willChange: 'transform, opacity',
    });
    const face = divEl(doc, {
      position: 'absolute',
      inset: '0',
      borderRadius: '50%',
      overflow: 'hidden',
      transformStyle: 'preserve-3d',
      // Struck gold: a domed face lit from the upper left, a raised rim with
      // a reeded edge and an engraved inner ring.
      background: [
        `radial-gradient(circle at 34% 30%, ${alpha(m.spec, 0.95)} 0%, ${alpha(m.hi, 0.6)} 18%, transparent 46%)`,
        `repeating-conic-gradient(from 0deg, ${alpha(m.deep, 0.55)} 0deg 2.2deg, ${alpha(m.hi, 0.35)} 2.2deg 4.5deg)`,
        `radial-gradient(circle closest-side, ${m.hi} 0%, ${m.base} 64%, ${m.deep} 80%, transparent 81%)`,
      ].join(', '),
      boxShadow: [
        `inset 0 0 0 ${round(diam * 0.035)}cqw ${alpha(m.deep, 0.9)}`,
        `inset 0 0 0 ${round(diam * 0.11)}cqw ${alpha(m.hi, 0.0)}`,
        `inset ${round(diam * 0.02)}cqw ${round(diam * 0.03)}cqw ${round(diam * 0.05)}cqw ${alpha(m.spec, 0.55)}`,
        `inset ${round(-diam * 0.03)}cqw ${round(-diam * 0.04)}cqw ${round(diam * 0.07)}cqw rgba(40, 24, 8, 0.5)`,
      ].join(', '),
    });
    // Inner engraved ring + the face's own field.
    const field = divEl(doc, {
      position: 'absolute',
      inset: '17%',
      borderRadius: '50%',
      background: `radial-gradient(circle at 38% 32%, ${m.hi} 0%, ${m.base} 70%, ${m.deep} 100%)`,
      boxShadow: `0 0 0 ${round(diam * 0.018)}cqw rgba(40, 24, 8, 0.55), 0 0 0 ${round(diam * 0.04)}cqw ${alpha(m.spec, 0.35)}`,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontFamily: SERIF,
      fontWeight: '700',
      fontSize: `${round(diam * 0.38)}cqw`,
      lineHeight: '1',
      color: 'rgba(58, 36, 12, 0.88)',
      textShadow: `0 ${round(diam * 0.012)}cqw 0 ${alpha(m.spec, 0.7)}`,
    });
    if (numbered) field.textContent = String(n);
    face.appendChild(field);
    const glint = divEl(doc, {
      position: 'absolute',
      top: '-20%',
      left: '0',
      width: '45%',
      height: '140%',
      background: `linear-gradient(90deg, transparent 0%, ${alpha(m.spec, 0.85)} 50%, transparent 100%)`,
      transform: 'translateX(-160%) skewX(-18deg)',
      opacity: '0',
    });
    face.appendChild(glint);
    body.appendChild(face);
    wrap.append(shadow, body);
    root.appendChild(wrap);
    return { sq, wrap, body, face, shadow, glint, x, y };
  };

  const drop = (coin: Coin, delay: number, seed: number): Promise<void> => {
    if (reduced) return scope.animate(coin.wrap, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, delay, fill: 'backwards' });
    const fall = 340;
    // Height reads as scale (toward the camera); the shadow shrinks and
    // fades with height and spreads on contact.
    void scope.animate(coin.body, [
      { transform: 'scale(1.9)', opacity: 0, easing: EASE_GRAVITY },
      { transform: 'scale(1.55)', opacity: 1, offset: 0.15, easing: EASE_GRAVITY },
      { transform: 'scale(1)', opacity: 1, offset: 0.62, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      { transform: 'scale(1.07)', opacity: 1, offset: 0.78, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: Math.round(fall / 0.62), delay, fill: 'backwards' });
    void scope.animate(coin.shadow, [
      { transform: 'translate(1.6cqw, 2.6cqw) scale(0.5)', opacity: 0 },
      { transform: 'translate(1.1cqw, 1.8cqw) scale(0.62)', opacity: 0.3, offset: 0.15 },
      { transform: 'translate(0.18cqw, 0.3cqw) scale(1.12)', opacity: 1, offset: 0.62 },
      { transform: 'translate(0.3cqw, 0.5cqw) scale(1)', opacity: 0.85, offset: 0.78 },
      { transform: 'translate(0.18cqw, 0.3cqw) scale(1.08)', opacity: 1 },
    ], { duration: Math.round(fall / 0.62), delay, easing: 'linear', fill: 'backwards' });
    void sparkBurst(scope, doc, root, coin.x, coin.y, metalFor('ivory'), { count: 5, spread: 22, size: 0.3, delay: delay + fall, duration: 480, seed });
    // Spin-down wobble on the face, after the rebound.
    return scope.animate(coin.face, wobbleFrames(seed), { duration: 1100, delay: delay + fall + 90, easing: 'linear' });
  };

  const glintRipple = (list: Coin[], delay: number) => {
    if (reduced) return;
    list.forEach((coin, i) => {
      void scope.animate(coin.glint, [
        { transform: 'translateX(-160%) skewX(-18deg)', opacity: 0 },
        { opacity: 1, offset: 0.25 },
        { opacity: 1, offset: 0.7 },
        { transform: 'translateX(260%) skewX(-18deg)', opacity: 0 },
      ], { duration: 620, delay: delay + i * 80, easing: 'cubic-bezier(0.45, 0, 0.3, 1)' });
    });
  };

  const add = (list: Square[]): Promise<void> => {
    if (cleared || life.dead()) return Promise.resolve();
    const fresh = validSquares(list).filter((sq) => !coins.has(sq));
    const made = fresh.map((sq) => {
      count += 1;
      const coin = makeCoin(sq, count);
      coins.set(sq, coin);
      return coin;
    });
    const jobs = made.map((coin, i) => drop(coin, i * stagger, count * 7 + i * 13 + coin.sq.charCodeAt(0)));
    const settledAt = (made.length - 1) * stagger + 340 + 90 + 1100;
    glintRipple(made, Math.max(0, settledAt - 300));
    return Promise.all(jobs).then(() => undefined);
  };

  const remove = (sq: Square): Promise<void> => {
    const coin = isSquare(sq) ? coins.get(sq) : undefined;
    if (!coin || cleared || life.dead()) return Promise.resolve();
    coins.delete(sq);
    if (reduced) {
      return scope.animate(coin.wrap, [{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }).then(() => coin.wrap.remove());
    }
    // Flicked toward the nearest board edge, sliding to a stop on friction.
    const dx = coin.x < 400 ? -1 : 1;
    const dy = coin.y < 400 ? -0.35 : 0.35;
    const to = at(coin.x + dx * 90, coin.y + dy * 90);
    return Promise.all([
      scope.animate(coin.wrap, [
        { transform: at(coin.x, coin.y), opacity: 1 },
        { transform: to, opacity: 0 },
      ], { duration: 560, easing: 'cubic-bezier(0.15, 0.7, 0.3, 1)', fill: 'forwards' }),
      scope.animate(coin.face, [
        { transform: 'rotateY(0deg)' },
        { transform: `rotateY(${dx * 35}deg) rotateX(18deg)` },
      ], { duration: 560, easing: 'cubic-bezier(0.15, 0.7, 0.3, 1)', fill: 'forwards' }),
    ]).then(() => coin.wrap.remove());
  };

  let ready = add(first);

  return {
    get ready() { return ready; },
    get squares() { return Array.from(coins.keys()); },
    add: (list) => {
      ready = add(list);
      return ready;
    },
    remove,
    clear: (durationMs?: number) => {
      if (cleared) return Promise.resolve();
      cleared = true;
      if (life.dead()) return Promise.resolve();
      const ms = Math.max(0, durationMs ?? 420);
      if (ms === 0) {
        life.dispose();
        return Promise.resolve();
      }
      const t = reduced ? Math.min(ms, 200) : ms;
      // Gathered up: each coin lifts off the board and fades.
      const jobs = Array.from(coins.values()).map((coin, i) => Promise.all([
        scope.animate(coin.body, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(1.35)', opacity: 0 }], { duration: t, delay: reduced ? 0 : i * 30, easing: EASE_IN, fill: 'forwards' }),
        scope.animate(coin.shadow, [{ opacity: 1 }, { opacity: 0 }], { duration: t, delay: reduced ? 0 : i * 30, fill: 'forwards' }),
      ]));
      return Promise.all(jobs).then(() => life.dispose());
    },
  };
}
