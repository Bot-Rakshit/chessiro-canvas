// The WebGL board: a three.js scene laid exactly over the 2D board.
//
// Loaded lazily (dynamic import) by the controller on the first enter() /
// preload(), so three.js never lands in a bundle that doesn't use 3D.
//
// Render-on-demand: there is no animation loop while nothing moves. A frame
// is drawn when something calls invalidate(), and the loop keeps going only
// while a ticker (camera move, piece flight, orbit, particles) is alive.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import type {
  Enter3DOptions, Exit3DOptions, Focus3DOptions, Move3DOptions, Orbit3DOptions,
  Shake3DOptions, Square, View3DOptions,
} from '../types';
import type { Board3DHost } from './kit';
import {
  approachPose, cameraDistance, facingYaw, lerpCamera, nearestYaw, planSync, resolveMoveProfile,
  settlePose, squareXZ, TOP_DOWN_FOV,
  type CameraPose, type MoveProfile, type PieceCode3D, type Pose3D,
} from './plan';
import { Particles, dustPuff, emberTrail, goldMotes, impactBurst } from './particles';

export interface Engine {
  enter: (options: Enter3DOptions, reduced: boolean) => Promise<void>;
  exit: (options: Exit3DOptions, reduced: boolean) => Promise<void>;
  view: (options: View3DOptions, reduced: boolean) => Promise<void>;
  orbit: (options: Orbit3DOptions, reduced: boolean) => Promise<void>;
  focus: (square: Square, options: Focus3DOptions, reduced: boolean) => Promise<void>;
  move: (from: Square, to: Square, options: Move3DOptions, reduced: boolean) => Promise<void>;
  shake: (options: Shake3DOptions, reduced: boolean) => Promise<void>;
  sync: () => void;
  dispose: () => void;
}

export const DEFAULT_VIEW = { pitch: 48, yaw: -14, zoom: 1, fov: 30 } as const;

// ── model ──────────────────────────────────────────────────────────────

export interface PieceSet {
  templates: Map<PieceCode3D, THREE.Object3D>;
  /** Base radius (squares) per role, for toppling. */
  radius: Map<string, number>;
  height: Map<string, number>;
  dispose: () => void;
}

const CODES: PieceCode3D[] = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];

export async function parsePieceSet(buffer: ArrayBuffer, anisotropy: number): Promise<PieceSet> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buffer, '');
  const templates = new Map<PieceCode3D, THREE.Object3D>();
  const radius = new Map<string, number>();
  const height = new Map<string, number>();
  const materials = new Map<string, THREE.MeshPhysicalMaterial>();
  const owned: Array<{ dispose: () => void }> = [];
  for (const code of CODES) {
    const node = gltf.scene.getObjectByName(code);
    if (!node) throw new Error(`chessiro-canvas/3d: the model has no "${code}" node`);
    // Keep the node's own transform: with KHR_mesh_quantization it carries
    // the dequantisation (scale + offset). Origins are already at the base.
    node.updateMatrixWorld(true);
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const src = mesh.material as THREE.MeshStandardMaterial;
      let mat = materials.get(src.uuid);
      if (!mat) {
        // Polished marble: a lacquer clearcoat over the scanned albedo, so
        // highlights glide across the pieces as the camera moves.
        const dark = code[0] === 'b';
        mat = new THREE.MeshPhysicalMaterial({
          map: src.map,
          normalMap: src.normalMap,
          normalScale: new THREE.Vector2(1, 1),
          roughnessMap: src.roughnessMap,
          metalnessMap: src.metalnessMap,
          aoMap: src.aoMap,
          aoMapIntensity: 0.85,
          roughness: dark ? 0.9 : 0.92,
          metalness: 0,
          clearcoat: dark ? 0.5 : 0.45,
          clearcoatRoughness: dark ? 0.2 : 0.24,
          color: dark ? new THREE.Color('#d9d2c8') : new THREE.Color('#f2ebde'),
          envMapIntensity: 1,
          side: THREE.FrontSide,
        });
        for (const t of [src.map, src.normalMap, src.roughnessMap, src.aoMap]) {
          if (t) { t.anisotropy = anisotropy; owned.push(t); }
        }
        if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
        materials.set(src.uuid, mat);
        owned.push(mat);
        src.dispose();
      }
      mesh.material = mat;
      owned.push(mesh.geometry);
    });
    const box = new THREE.Box3().setFromObject(node);
    radius.set(code[1], Math.max(0.2, Math.min(box.max.x - box.min.x, box.max.z - box.min.z) / 2));
    height.set(code[1], box.max.y);
    templates.set(code, node);
  }
  return {
    templates, radius, height,
    dispose: () => {
      const seen = new Set<unknown>();
      for (const o of owned) {
        if (seen.has(o)) continue;
        seen.add(o);
        o.dispose();
      }
    },
  };
}

// ── helpers ────────────────────────────────────────────────────────────

const DEG = Math.PI / 180;
/** Contact-shadow (ambient occlusion) strength under a resting piece. */
const BLOB_OPACITY = 0.42;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function roundedRect(half: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const rr = clamp(r, 0.001, half);
  s.moveTo(-half + rr, -half);
  s.lineTo(half - rr, -half);
  s.quadraticCurveTo(half, -half, half, -half + rr);
  s.lineTo(half, half - rr);
  s.quadraticCurveTo(half, half, half - rr, half);
  s.lineTo(-half + rr, half);
  s.quadraticCurveTo(-half, half, -half, half - rr);
  s.lineTo(-half, -half + rr);
  s.quadraticCurveTo(-half, -half, -half + rr, -half);
  return s;
}

/** Flat top geometry (y = 0 plane) with UVs mapping the 2D board image. */
function topGeometry(half: number, r: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(roundedRect(half, r), 12);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + half) / (2 * half), (pos.getY(i) + half) / (2 * half));
  }
  g.rotateX(-Math.PI / 2);
  return g;
}

// Alpha maps are read from the GREEN channel, so these are drawn as opaque
// greyscale (white = opaque) on black.

/** Soft radial falloff for contact shadows. */
function radialTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgb(255,255,255)');
  grad.addColorStop(0.3, 'rgb(190,190,190)');
  grad.addColorStop(0.62, 'rgb(60,60,60)');
  grad.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Thin soft ring (a shockwave decal). */
function ringTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 128, 128);
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgb(0,0,0)');
  grad.addColorStop(0.55, 'rgb(40,40,40)');
  grad.addColorStop(0.82, 'rgb(255,255,255)');
  grad.addColorStop(0.9, 'rgb(150,150,150)');
  grad.addColorStop(1, 'rgb(0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** Soft rounded-rectangle falloff (ambient occlusion under the slab). */
function slabAoTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 256);
  // Feathered rounded rectangle: a dense core falling off to nothing at the edge.
  for (let i = 0; i < 40; i++) {
    const inset = 4 + i * 1.5;
    g.fillStyle = 'rgba(255,255,255,0.05)';
    g.beginPath();
    g.roundRect(inset, inset, 256 - 2 * inset, 256 - 2 * inset, 60 - i);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function svgToCanvas(svg: string, px: number): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = px;
      const g = c.getContext('2d');
      if (!g) { URL.revokeObjectURL(url); reject(new Error('no 2d context')); return; }
      g.drawImage(img, 0, 0, px, px);
      URL.revokeObjectURL(url);
      resolve(c);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('board raster failed')); };
    img.src = url;
  });
}

function shade(hex: string, k: number): THREE.Color {
  const c = new THREE.Color();
  try { c.set(hex); } catch { c.set('#5a4636'); }
  c.multiplyScalar(k);
  return c;
}

// ── actors ─────────────────────────────────────────────────────────────

interface Actor {
  id: number;
  code: PieceCode3D;
  square: string;
  /** Board position + heading of travel. */
  root: THREE.Group;
  /** Lean toward the heading (rotation.x). */
  lean: THREE.Group;
  /** Facing + spin (rotation.y), pivot offset for topples. */
  spin: THREE.Group;
  /** The model; scale = squash/stretch. */
  body: THREE.Object3D;
  shadow: THREE.Mesh;
  shadowMat: THREE.MeshBasicMaterial;
  /** Cancels whatever animation currently drives it. */
  stop: (() => void) | null;
  fadingMats?: THREE.Material[];
}

// ── engine ─────────────────────────────────────────────────────────────

interface Ticker { (dt: number, now: number): boolean }

export function createEngine(host: Board3DHost, set: PieceSet, options: Enter3DOptions): Engine {
  const container = host.container();
  if (!container) throw new Error('chessiro-canvas/3d: board is not mounted');
  const doc = container.ownerDocument;

  // ── renderer + canvas ──
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('data-cc-webgl', '');
  canvas.setAttribute('aria-hidden', 'true');
  Object.assign(canvas.style, {
    position: 'absolute', inset: '0', width: '100%', height: '100%',
    pointerEvents: 'none', zIndex: '25', opacity: '0', borderRadius: '0',
  } as Partial<CSSStyleDeclaration>);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = options.exposure ?? 1.05;
  const shadowsOn = options.shadows !== false;
  renderer.shadowMap.enabled = shadowsOn;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const maxDpr = options.maxDpr ?? 2;
  const anisotropy = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const envRT = pmrem.fromScene(room, 0.035);
  room.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  });
  // Reflections are set per material (scene.environment would force one
  // intensity on everything): strong on gold and lacquered pieces, faint on
  // the board so the key light's shadows keep their contrast.
  const withEnv = <M extends THREE.MeshStandardMaterial>(m: M, intensity: number): M => {
    m.envMap = envRT.texture;
    m.envMapIntensity = intensity;
    m.needsUpdate = true;
    return m;
  };
  for (const t of set.templates.values()) {
    t.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if ((o as THREE.Mesh).isMesh && m && m.envMap !== envRT.texture) withEnv(m, m.color.r < 0.9 ? 1.25 : 0.95);
    });
  }

  const camera = new THREE.PerspectiveCamera(TOP_DOWN_FOV, 1, 0.1, 1000);

  // ── lights: warm studio key, golden rim, soft fill ──
  const hemi = new THREE.HemisphereLight('#fff4e2', '#2a1d12', 0.42);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#ffe2b8', 3.3);
  key.position.set(-7, 10, 6.5);
  key.castShadow = shadowsOn;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 5;
  key.shadow.blurSamples = 16;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight('#fff0cc', 1.5);
  rim.position.set(5, 3.6, -10);
  scene.add(rim);

  // ── board ──
  const board = new THREE.Group();
  scene.add(board);
  let frameHalf = 4;
  let marginSq = 0;
  const thickness = options.thickness ?? 0.42;

  const boardTexHi = new THREE.CanvasTexture(doc.createElement('canvas'));
  const boardTexLo = new THREE.CanvasTexture(doc.createElement('canvas'));
  for (const t of [boardTexHi, boardTexLo]) {
    t.colorSpace = THREE.SRGBColorSpace;
  }
  boardTexHi.anisotropy = anisotropy;
  boardTexLo.generateMipmaps = false;
  boardTexLo.minFilter = THREE.LinearFilter;

  const topLitMat = withEnv(new THREE.MeshPhysicalMaterial({
    // Albedo pulled down so the lit board lands close to the theme's flat
    // colours: the 2D → 3D hand-over reads as light arriving, not a recolour.
    map: boardTexHi, color: '#a9a39b', roughness: 0.6, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.28,
  }), 0.4);
  const topFlatMat = new THREE.MeshBasicMaterial({
    map: boardTexLo, transparent: true, toneMapped: false, depthWrite: false,
  });
  const slabMat = withEnv(new THREE.MeshPhysicalMaterial({ color: '#4a3626', roughness: 0.5, clearcoat: 0.55, clearcoatRoughness: 0.25 }), 0.8);
  const inlayColor = options.inlay === false ? null : options.inlay ?? '#c9973f';
  const inlayMat = withEnv(new THREE.MeshPhysicalMaterial({
    color: inlayColor ?? '#c9973f', metalness: 1, roughness: 0.24, transparent: true, opacity: 0, clearcoat: 0.3,
  }), 2.4);
  const floorMat = new THREE.ShadowMaterial({ color: '#1c1208', opacity: 0, transparent: true });
  const aoTex = slabAoTexture();
  const aoMat = new THREE.MeshBasicMaterial({ color: '#1c1208', alphaMap: aoTex, transparent: true, opacity: 0, depthWrite: false });
  const blobTex = radialTexture();
  const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const ringTex = ringTexture();

  // Impact light: a warm point light that flares at a slam/meteor touchdown
  // and lights the neighbouring pieces. Always present (intensity 0 at rest)
  // so the first impact doesn't trigger a shader recompile.
  const flare = new THREE.PointLight('#ffb468', 0, 6, 2);
  scene.add(flare);

  let topLit: THREE.Mesh | null = null;
  let topFlat: THREE.Mesh | null = null;
  let slab: THREE.Mesh | null = null;
  const inlay = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), floorMat);
  floor.receiveShadow = true;
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), aoMat);
  board.add(inlay, floor, ao);

  function buildBoardGeometry(): void {
    const sizePx = container!.clientWidth || 1;
    const boardPx = host.board()?.clientWidth || sizePx;
    const sqPx = boardPx / 8;
    marginSq = host.marginPx() / sqPx;
    frameHalf = 4 + marginSq;
    const r = Math.max(0.02, host.radiusPx() / sqPx);
    for (const m of [topLit, topFlat, slab]) {
      if (m) { board.remove(m); m.geometry.dispose(); }
    }
    for (const c of [...inlay.children]) { inlay.remove(c); (c as THREE.Mesh).geometry.dispose(); }
    const top = topGeometry(frameHalf, r);
    topLit = new THREE.Mesh(top, topLitMat);
    topLit.position.y = 0.0015;
    topLit.receiveShadow = true;
    topFlat = new THREE.Mesh(top.clone(), topFlatMat);
    topFlat.position.y = 0.006;
    topFlat.renderOrder = 2;
    const bevel = Math.min(0.06, thickness / 4);
    const slabGeo = new THREE.ExtrudeGeometry(roundedRect(frameHalf, r), {
      depth: thickness, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel,
      bevelSegments: 5, curveSegments: 12,
    });
    slabGeo.rotateX(Math.PI / 2);
    slabGeo.translate(0, -bevel, 0);
    slab = new THREE.Mesh(slabGeo, slabMat);
    slab.castShadow = true;
    slab.receiveShadow = true;
    board.add(slab, topLit, topFlat);
    if (inlayColor) {
      // Gold-leaf border between the squares and the frame (or along the
      // slab edge when the board has no frame).
      const w = 0.045;
      const h = 0.014;
      const e = marginSq > 0.05 ? 4 + w / 2 : 4 - w / 2;
      for (const [sx, sz, len] of [[0, -e, 2 * e + w], [0, e, 2 * e + w], [-e, 0, 2 * e - w], [e, 0, 2 * e - w]] as const) {
        const horiz = sx === 0;
        const m = new THREE.Mesh(new THREE.BoxGeometry(horiz ? len : w, h, horiz ? w : len), inlayMat);
        m.position.set(sx, 0.006 + h / 2, sz);
        m.receiveShadow = true;
        inlay.add(m);
      }
    }
    floor.position.y = -thickness - 0.003;
    ao.position.y = -thickness - 0.002;
    ao.scale.set(frameHalf * 2 * 1.3, 1, frameHalf * 2 * 1.3);
    // Shadow camera hugs the slab.
    const sc = key.shadow.camera as THREE.OrthographicCamera;
    sc.left = -frameHalf - 3; sc.right = frameHalf + 3; sc.top = frameHalf + 3; sc.bottom = -frameHalf - 3;
    sc.near = 1; sc.far = 40;
    sc.updateProjectionMatrix();
    const th = host.theme();
    slabMat.color.copy(shade(th.margin || th.darkSquare, 0.7));
  }

  let lastSvg = '';
  let rasterSeq = 0;
  async function rasterBoard(force = false): Promise<void> {
    const css = container!.clientWidth || 1;
    const dpr = renderer.getPixelRatio();
    const lo = Math.round(css * dpr);
    const hi = Math.min(renderer.capabilities.maxTextureSize, 4096, Math.max(2048, lo * 2));
    const svg = host.boardSvg(1000);
    if (!force && svg === lastSvg) return;
    lastSvg = svg;
    const seq = ++rasterSeq;
    try {
      const [cLo, cHi] = await Promise.all([svgToCanvas(svg, lo), svgToCanvas(svg, hi)]);
      if (seq !== rasterSeq || disposed) return;
      // GPU storage is immutable: a new size needs a fresh allocation.
      for (const [t, c] of [[boardTexLo, cLo], [boardTexHi, cHi]] as const) {
        const prev = t.image as HTMLCanvasElement | undefined;
        if (!prev || prev.width !== c.width || prev.height !== c.height) t.dispose();
        t.image = c;
        t.needsUpdate = true;
      }
      invalidate();
    } catch {
      /* keep the previous texture */
    }
  }

  // ── pieces ──
  const piecesGroup = new THREE.Group();
  scene.add(piecesGroup);
  const actors = new Map<string, Actor>();
  const dying = new Set<Actor>();
  let actorSeq = 0;

  function makeActor(code: PieceCode3D, square: string): Actor {
    const root = new THREE.Group();
    const lean = new THREE.Group();
    const spin = new THREE.Group();
    const body = set.templates.get(code)!.clone();
    spin.add(body);
    lean.add(spin);
    root.add(lean);
    const { x, z } = squareXZ(square, host.asWhite());
    root.position.set(x, 0, z);
    spin.rotation.y = facingYaw(code[0] as 'w' | 'b', host.asWhite());
    const shadowMat = new THREE.MeshBasicMaterial({
      color: '#1c1208', alphaMap: blobTex, transparent: true, opacity: BLOB_OPACITY, depthWrite: false,
    });
    const shadow = new THREE.Mesh(blobGeo, shadowMat);
    const r = set.radius.get(code[1]) ?? 0.3;
    shadow.scale.set(r * 2.25, 1, r * 2.25);
    shadow.position.set(x, 0.003, z);
    shadow.renderOrder = 1;
    piecesGroup.add(root, shadow);
    return { id: ++actorSeq, code, square, root, lean, spin, body, shadow, shadowMat, stop: null };
  }

  function placeShadow(a: Actor, y: number): void {
    const r = set.radius.get(a.code[1]) ?? 0.3;
    const k = 1 + 0.42 * Math.max(0, y);
    a.shadow.position.set(a.root.position.x, 0.003, a.root.position.z);
    a.shadow.scale.set(r * 2.25 * k, 1, r * 2.25 * k);
    a.shadowMat.opacity = BLOB_OPACITY / (1 + 0.9 * Math.max(0, y));
  }

  function removeActor(a: Actor): void {
    a.stop?.();
    a.stop = null;
    piecesGroup.remove(a.root, a.shadow);
    a.shadowMat.dispose();
    for (const m of a.fadingMats ?? []) m.dispose();
    dying.delete(a);
  }

  function snapActor(a: Actor, square: string): void {
    a.stop?.();
    a.stop = null;
    a.square = square;
    const { x, z } = squareXZ(square, host.asWhite());
    a.root.position.set(x, 0, z);
    a.root.rotation.set(0, 0, 0);
    a.lean.rotation.set(0, 0, 0);
    a.spin.position.set(0, 0, 0);
    a.spin.rotation.set(0, facingYaw(a.code[0] as 'w' | 'b', host.asWhite()), 0);
    a.body.scale.set(1, 1, 1);
    placeShadow(a, 0);
  }

  function rebuildActors(): void {
    for (const a of [...actors.values(), ...dying]) removeActor(a);
    actors.clear();
    committed = boardCodes();
    for (const [sq, code] of boardCodes()) actors.set(sq, makeActor(code, sq));
  }

  function boardCodes(): Map<string, PieceCode3D> {
    const m = new Map<string, PieceCode3D>();
    for (const [sq, p] of host.pieces()) m.set(sq, `${p.color}${p.role.toUpperCase()}` as PieceCode3D);
    return m;
  }

  // ── loop ──
  const tickers = new Set<Ticker>();
  let raf = 0;
  let last = 0;
  let disposed = false;
  const particles = new Particles();
  scene.add(particles.group);

  function invalidate(): void {
    if (raf || disposed) return;
    raf = requestAnimationFrame(frame);
  }
  function frame(now: number): void {
    raf = 0;
    if (disposed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    for (const t of [...tickers]) {
      let keep = false;
      try { keep = t(dt, now); } catch { keep = false; }
      if (!keep) tickers.delete(t);
    }
    if (particles.alive) particles.step(dt);
    applyCamera();
    renderer.render(scene, camera);
    if (tickers.size > 0 || particles.alive) invalidate();
    else last = 0;
  }

  /** Run `fn(u)` for u in 0..1 over `ms`. Resolves at the end or when cancelled. */
  // Resolvers of every tween still running, so dispose() can settle them:
  // a reset()/unmount mid-move must never leave an awaited move() or enter()
  // hanging (scripts and app code await these).
  const pendingTweens = new Set<() => void>();

  function tween(ms: number, fn: (u: number, dt: number) => void): { done: Promise<void>; cancel: () => void } {
    let start = -1;
    let settle!: () => void;
    const done = new Promise<void>((r) => { settle = r; });
    let alive = true;
    const resolve = () => { pendingTweens.delete(resolve); settle(); };
    if (disposed) { alive = false; settle(); return { done, cancel: () => {} }; }
    pendingTweens.add(resolve);
    const t: Ticker = (dt, now) => {
      if (!alive) return false;
      if (start < 0) start = now;
      const u = ms <= 0 ? 1 : Math.min(1, (now - start) / ms);
      fn(u, dt);
      if (u >= 1) { alive = false; resolve(); return false; }
      return true;
    };
    tickers.add(t);
    invalidate();
    return {
      done,
      cancel: () => {
        if (!alive) return;
        alive = false;
        tickers.delete(t);
        resolve();
      },
    };
  }

  const wait = (ms: number) => tween(ms, () => {}).done;

  // ── camera ──
  const topDown = (): CameraPose => ({ pitch: 0, yaw: 0, zoom: 1, fov: TOP_DOWN_FOV, tx: 0, ty: 0, tz: 0 });
  let cam: CameraPose = topDown();
  let lit = 0; // 0 = flat 2D look, 1 = full physical board
  let shakeOffset = new THREE.Vector3();
  let camMove: { cancel: () => void } | null = null;

  function setLit(k: number): void {
    lit = clamp(k, 0, 1);
    topFlatMat.opacity = 1 - lit;
    topFlat!.visible = lit < 0.999;
    inlayMat.opacity = lit;
    inlay.visible = lit > 0.001;
    floorMat.opacity = 0.34 * lit;
    aoMat.opacity = 0.42 * lit;
  }

  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const tmp = new THREE.Vector3();
  const fitPts: THREE.Vector3[] = Array.from({ length: 12 }, () => new THREE.Vector3());

  /**
   * Frame the whole set for the current pitch/yaw: the distance that fits
   * the slab and the standing pieces, and a shift that centres them. Straight
   * overhead it reduces to "the slab fills the canvas" — the 2D board's box.
   */
  function fitBoard(fov: number, aspect: number, pitch: number): { d: number; sx: number; sy: number } {
    const tilt = smoothstep(0, 16, pitch);
    const H = frameHalf;
    const hr = 1.7 * tilt;
    let i = 0;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        fitPts[i++].set(sx * H, 0, sz * H);
        fitPts[i++].set(sx * H, -thickness, sz * H);
        fitPts[i++].set(sx * 4, hr, sz * 4);
      }
    }
    const tanY = Math.tan((fov * DEG) / 2);
    const tanX = tanY * aspect;
    const pad = 1 - 0.07 * tilt;
    let d = cameraDistance(frameHalf * 2, 1, fov);
    let sx = 0;
    let sy = 0;
    for (let iter = 0; iter < 4; iter++) {
      let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
      for (const p of fitPts) {
        // View-space coordinates relative to a camera at (target - forward·d).
        tmp.copy(p).addScaledVector(forward, d).addScaledVector(right, -sx).addScaledVector(up, -sy);
        const vz = tmp.dot(forward);
        const x = tmp.dot(right) / (vz * tanX);
        const y = tmp.dot(up) / (vz * tanY);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      }
      const ext = Math.max((maxX - minX) / 2, (maxY - minY) / 2);
      sx += ((minX + maxX) / 2) * d * tanX * tilt;
      sy += ((minY + maxY) / 2) * d * tanY * tilt;
      d *= ext / pad;
    }
    return { d, sx, sy };
  }

  function applyCamera(): void {
    const w = canvas.clientWidth || container!.clientWidth || 1;
    const h = canvas.clientHeight || container!.clientHeight || 1;
    camera.fov = cam.fov;
    camera.aspect = w / h;
    euler.set(-Math.PI / 2 + cam.pitch * DEG, cam.yaw * DEG, 0, 'YXZ');
    camera.quaternion.setFromEuler(euler);
    forward.set(0, 0, -1).applyQuaternion(camera.quaternion);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const fit = fitBoard(cam.fov, camera.aspect, cam.pitch);
    const d = fit.d / Math.max(0.05, cam.zoom);
    // Centring applies to whole-board shots; a focus on a square owns its target.
    const centre = 1 - smoothstep(0, 0.6, Math.hypot(cam.tx, cam.tz));
    camera.position.set(cam.tx, cam.ty, cam.tz)
      .addScaledVector(right, fit.sx * centre)
      .addScaledVector(up, fit.sy * centre)
      .addScaledVector(forward, -d)
      .add(shakeOffset);
    const reach = frameHalf * 1.8 + 8;
    camera.near = Math.max(0.3, d - reach);
    camera.far = d + reach + 40;
    camera.updateProjectionMatrix();
    particles.setScale((h * renderer.getPixelRatio()) / (2 * Math.tan((cam.fov * DEG) / 2)));
  }

  function moveCamera(to: CameraPose, ms: number, lead: 'in' | 'out' | 'even' = 'even', litTo?: number): Promise<void> {
    camMove?.cancel();
    const from = { ...cam };
    const litFrom = lit;
    const t = tween(ms, (u) => {
      cam = lerpCamera(from, to, u, lead);
      if (litTo !== undefined) {
        const k = litTo > litFrom ? smoothstep(0.03, 0.42, u) : smoothstep(0.62, 0.97, u);
        setLit(litFrom + (litTo - litFrom) * k);
      }
    });
    camMove = t;
    return t.done.then(() => { if (camMove === t) camMove = null; });
  }

  function poseFrom(o: { pitch?: number; yaw?: number; zoom?: number; fov?: number; target?: Square | 'center' }, base: CameraPose): CameraPose {
    const pose = { ...base };
    if (o.pitch !== undefined) pose.pitch = clamp(o.pitch, 0, 84);
    if (o.yaw !== undefined) pose.yaw = nearestYaw(o.yaw, base.yaw);
    if (o.zoom !== undefined) pose.zoom = clamp(o.zoom, 0.3, 8);
    if (o.fov !== undefined) pose.fov = clamp(o.fov, 8, 80);
    if (o.target !== undefined) {
      if (o.target === 'center') { pose.tx = 0; pose.tz = 0; pose.ty = 0; } else {
        const { x, z } = squareXZ(o.target, host.asWhite());
        pose.tx = x; pose.tz = z; pose.ty = 0.4;
      }
    }
    return pose;
  }

  // ── DOM hand-over ──
  const hidden: Array<{ el: HTMLElement; visibility: string }> = [];
  function hideDom(): void {
    if (hidden.length) return;
    for (const el of host.boardLayers()) {
      hidden.push({ el, visibility: el.style.visibility });
      el.style.visibility = 'hidden';
    }
  }
  function showDom(): void {
    for (const { el, visibility } of hidden.splice(0)) el.style.visibility = visibility;
  }
  let leaving = false;
  let fadeMove: { cancel: () => void } | null = null;
  function fadeCanvas(from: number, to: number, ms: number): Promise<void> {
    fadeMove?.cancel();
    canvas.style.opacity = String(from);
    const t = tween(ms, (u) => {
      const k = u * u * (3 - 2 * u);
      canvas.style.opacity = String(from + (to - from) * k);
    });
    fadeMove = t;
    return t.done.then(() => { if (fadeMove === t) fadeMove = null; });
  }

  // ── resize ──
  let ro: ResizeObserver | null = null;
  let lastW = 0;
  function resize(): void {
    const w = container!.clientWidth;
    const h = container!.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, maxDpr));
    renderer.setSize(w, h, false);
    if (Math.abs(w - lastW) > 1) {
      lastW = w;
      buildBoardGeometry();
      setLit(lit);
      void rasterBoard(true);
    }
    invalidate();
  }
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => resize());
    ro.observe(container);
  }

  // ── moves ──
  function heading(dx: number, dz: number): number {
    return Math.abs(dx) + Math.abs(dz) < 1e-6 ? 0 : Math.atan2(dx, dz);
  }

  function applyPose(a: Actor, pose: Pose3D, head: number, baseFacing: number): void {
    a.root.position.set(pose.x, Math.max(0, pose.y), pose.z);
    a.root.rotation.set(0, head, 0);
    a.lean.rotation.set(pose.lean, 0, 0);
    a.spin.rotation.set(0, baseFacing + pose.spin - head, 0);
    a.body.scale.set(pose.sxz, pose.sy, pose.sxz);
    placeShadow(a, pose.y);
  }

  function shakeCamera(amplitude: number, ms: number): Promise<void> {
    if (amplitude <= 0) return Promise.resolve();
    const seed = Math.random() * 100;
    return tween(ms, (u) => {
      const decay = (1 - u) ** 2;
      const t = u * ms / 1000;
      shakeOffset.set(
        Math.sin(seed + t * 61) * amplitude * decay,
        Math.sin(seed * 1.7 + t * 47) * amplitude * 0.6 * decay,
        Math.sin(seed * 2.3 + t * 53) * amplitude * decay,
      );
      if (u >= 1) shakeOffset.set(0, 0, 0);
    }).done;
  }

  /** A shockwave decal on the board: a ring pushed outward that fades. */
  function shockRing(x: number, z: number, color: string, alpha: number, radius: number, ms: number, additive = false): void {
    const mat = new THREE.MeshBasicMaterial({
      color, alphaMap: ringTex, transparent: true, opacity: alpha, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, toneMapped: !additive,
    });
    const m = new THREE.Mesh(blobGeo, mat);
    m.position.set(x, 0.008, z);
    m.renderOrder = 3;
    scene.add(m);
    void tween(ms, (u) => {
      const k = 1 - (1 - u) ** 3;
      const r = 0.5 + (radius - 0.5) * k;
      m.scale.set(r * 2, 1, r * 2);
      mat.opacity = alpha * (1 - u) ** 1.5;
    }).done.then(() => { scene.remove(m); mat.dispose(); });
  }

  /** Flash the impact light: instant attack, smooth decay. */
  function lightFlare(x: number, z: number, peak: number, ms: number): void {
    flare.position.set(x, 0.7, z);
    void tween(ms, (u) => {
      flare.intensity = peak * (1 - u) ** 2;
      if (u >= 1) flare.intensity = 0;
    });
  }

  function fadeOutActor(a: Actor, ms: number, motes: boolean): Promise<void> {
    const mats: THREE.Material[] = [];
    a.body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const clone = (m.material as THREE.Material).clone();
      clone.transparent = true;
      m.material = clone;
      mats.push(clone);
    });
    a.fadingMats = mats;
    if (motes) goldMotes(particles, a.root.position.x, a.root.position.z);
    return tween(ms, (u) => {
      for (const m of mats) m.opacity = 1 - u;
      a.shadowMat.opacity *= 1 - u * 0.5;
    }).done.then(() => removeActor(a));
  }

  /** Captured piece: tip over its base edge, lie a beat, then fade with gold motes. */
  function topple(a: Actor, dx: number, dz: number, quick = false): void {
    dying.add(a);
    a.stop?.();
    const dir = heading(dx, dz);
    const r = set.radius.get(a.code[1]) ?? 0.3;
    const facing = a.spin.rotation.y;
    // Pivot on the far edge of the base.
    a.root.rotation.set(0, dir, 0);
    a.root.position.x += Math.sin(dir) * r;
    a.root.position.z += Math.cos(dir) * r;
    a.spin.position.set(0, 0, -r);
    a.spin.rotation.set(0, facing - dir, 0);
    const fall = quick ? 260 : 460;
    let cancelled = false;
    const t = tween(fall + 260, (u) => {
      const ms = u * (fall + 260);
      let ang: number;
      if (ms < fall) {
        const k = ms / fall;
        ang = (Math.PI / 2) * k * k; // gravity: slow start, fast finish
      } else {
        const k = (ms - fall) / 260;
        ang = Math.PI / 2 - 0.09 * Math.sin(Math.PI * k) * (1 - k); // small bounce
      }
      a.lean.rotation.x = Math.min(Math.PI / 2, ang);
      a.shadowMat.opacity = BLOB_OPACITY * (1 - 0.5 * Math.min(1, ang / (Math.PI / 2)));
      a.shadow.position.set(
        a.root.position.x - Math.sin(dir) * r * (1 - Math.cos(ang)),
        0.003,
        a.root.position.z - Math.cos(dir) * r * (1 - Math.cos(ang)),
      );
    });
    a.stop = () => { cancelled = true; t.cancel(); };
    void t.done.then(async () => {
      if (cancelled || disposed) return;
      dustPuff(particles, a.root.position.x + Math.sin(dir) * 0.5, a.root.position.z + Math.cos(dir) * 0.5, 0.35);
      await wait(quick ? 120 : 380);
      if (cancelled || disposed) return;
      await fadeOutActor(a, 620, true);
    });
  }

  /** Captured piece knocked flying: tumbles, bounces, slides off the slab and falls. */
  function blast(a: Actor, dx: number, dz: number, power: number): void {
    dying.add(a);
    a.stop?.();
    // Fly outward: blend the hit direction with "away from the centre".
    const px = a.root.position.x;
    const pz = a.root.position.z;
    let hx = dx;
    let hz = dz;
    const hl = Math.hypot(hx, hz) || 1;
    hx /= hl; hz /= hl;
    const ol = Math.hypot(px, pz) || 1;
    let ux = hx * 0.55 + (px / ol) * 0.45;
    let uz = hz * 0.55 + (pz / ol) * 0.45;
    const ul = Math.hypot(ux, uz) || 1;
    ux /= ul; uz /= ul;
    const dir = Math.atan2(ux, uz);
    const height = set.height.get(a.code[1]) ?? 1;
    const r = set.radius.get(a.code[1]) ?? 0.3;
    const hcm = height * 0.36;
    const facing = a.spin.rotation.y;
    a.root.rotation.set(0, dir, 0);
    a.spin.position.set(0, -hcm, 0);
    a.spin.rotation.set(0, facing - dir, 0);
    let x = px; let z = pz; let y = hcm;
    // Distance to the slab edge along the flight, so it reliably leaves the board.
    const edge = frameHalf + 0.2;
    const tx = ux > 0 ? (edge - px) / ux : ux < 0 ? (-edge - px) / ux : Infinity;
    const tz = uz > 0 ? (edge - pz) / uz : uz < 0 ? (-edge - pz) / uz : Infinity;
    const toEdge = Math.min(tx, tz);
    let vh = clamp((toEdge + 0.6) * 1.25, 3.2, 9) * (0.75 + 0.25 * power);
    let vy = 3.4 + 2.2 * power;
    let ang = 0;
    let w = 9 + 5 * power;
    const g = 24;
    let age = 0;
    let fading: Promise<void> | null = null;
    let alive = true;
    const step: Ticker = (dt) => {
      if (!alive) return false;
      age += dt;
      vy -= g * dt;
      x += ux * vh * dt;
      z += uz * vh * dt;
      y += vy * dt;
      ang += w * dt;
      const onSlab = Math.abs(x) < frameHalf && Math.abs(z) < frameHalf;
      const support = hcm * Math.abs(Math.cos(ang)) + r * 0.85 * Math.abs(Math.sin(ang));
      if (onSlab && y < support && vy < 0) {
        y = support;
        vy = Math.abs(vy) > 1.2 ? -vy * 0.34 : 0;
        vh *= 0.78;
        w *= 0.62;
        if (vy === 0) vh = Math.max(vh - 3 * dt, 1.6); // keep sliding toward the edge
      }
      if (onSlab && vy === 0) {
        // Resting on the board: settle onto its side and slide.
        const lying = Math.PI / 2 + Math.PI * Math.round((ang - Math.PI / 2) / Math.PI);
        ang += (lying - ang) * Math.min(1, 10 * dt);
        w *= Math.exp(-6 * dt);
      }
      a.root.position.set(x, y, z);
      a.lean.rotation.x = ang;
      a.shadow.position.set(x, 0.003, z);
      const hgt = Math.max(0, y - hcm);
      const k = 1 + 0.42 * hgt;
      a.shadow.scale.set(r * 2.25 * k, 1, r * 2.25 * k);
      a.shadowMat.opacity = onSlab ? BLOB_OPACITY / (1 + 0.9 * hgt) : 0;
      if (!fading && (y < -thickness - 0.4 || age > 2.2)) {
        fading = fadeOutActor(a, 380, false);
      }
      if (y < -thickness - 6) { alive = false; removeActor(a); return false; }
      return true;
    };
    a.stop = () => { alive = false; tickers.delete(step); };
    tickers.add(step);
    invalidate();
  }

  function runMove(a: Actor, toSquare: string, opts: Move3DOptions, reduced: boolean, victim: Actor | null, promoteTo?: PieceCode3D): Promise<void> {
    a.stop?.();
    const asWhite = host.asWhite();
    const from = { x: a.root.position.x, z: a.root.position.z };
    const to = squareXZ(toSquare, asWhite);
    const p: MoveProfile = resolveMoveProfile(from, to, opts, reduced);
    const head = heading(to.x - from.x, to.z - from.z);
    const baseFacing = facingYaw(a.code[0] as 'w' | 'b', asWhite);
    let cancelled = false;
    let hit = false;
    const knockAt = p.style === 'lift' ? 0.8 : p.style === 'glide' ? 0.85 : 0.93;
    const trail = p.style === 'meteor' && p.particles;
    const approach = tween(p.approachMs, (u) => {
      const pose = approachPose(p, u);
      applyPose(a, pose, head, baseFacing);
      if (trail && u > 0.3 && u < 0.995) emberTrail(particles, pose.x, pose.y + 0.6, pose.z, 0.6 + 0.6 * u);
      if (victim && !hit && u >= knockAt) {
        hit = true;
        const cap = p.capture;
        if (cap === 'blast') blast(victim, to.x - from.x || 0.001, to.z - from.z, p.style === 'meteor' ? 1 : 0.7);
        else if (cap === 'topple') topple(victim, to.x - from.x || 0.001, to.z - from.z, p.style === 'glide');
        else { dying.add(victim); void fadeOutActor(victim, 300, false); }
      }
    });
    let settle: { cancel: () => void } | null = null;
    a.stop = () => { cancelled = true; approach.cancel(); settle?.cancel(); };
    return approach.done.then(async () => {
      if (cancelled || disposed) return;
      // Impact.
      opts.onImpact?.();
      if (p.particles) {
        if (p.style === 'slam') {
          impactBurst(particles, to.x, to.z, 0.9, false);
          shockRing(to.x, to.z, '#7a5c3c', 0.5, 3.0, 560);
          lightFlare(to.x, to.z, 9, 420);
        } else if (p.style === 'meteor') {
          impactBurst(particles, to.x, to.z, 1.15, true);
          shockRing(to.x, to.z, '#7a5c3c', 0.55, 3.8, 700);
          shockRing(to.x, to.z, '#e0662f', 0.45, 2.2, 380, true);
          lightFlare(to.x, to.z, 26, 650);
        } else if (p.style === 'lift') dustPuff(particles, to.x, to.z, victim ? 0.5 : 0.28);
      }
      if (p.shake > 0) void shakeCamera(p.shake, p.style === 'meteor' ? 520 : 420);
      if (promoteTo) {
        const fresh = makeActor(promoteTo, toSquare);
        piecesGroup.remove(a.root, a.shadow);
        a.shadowMat.dispose();
        a.root = fresh.root; a.lean = fresh.lean; a.spin = fresh.spin; a.body = fresh.body;
        a.shadow = fresh.shadow; a.shadowMat = fresh.shadowMat; a.code = promoteTo;
        goldMotes(particles, to.x, to.z);
      }
      const s = tween(p.settleMs, (u) => applyPose(a, settlePose(p, u), head, baseFacing));
      settle = s;
      await s.done;
      if (cancelled || disposed) return;
      snapActor(a, toSquare);
      a.stop = null;
      invalidate();
    });
  }

  // The position the board last committed. A sync only acts when THIS
  // changes: re-renders with the same position must not undo a 3D move()
  // that is ahead of the app's commit.
  let committed = new Map<string, PieceCode3D>();
  const sameCodes = (a: Map<string, PieceCode3D>, b: Map<string, PieceCode3D>) => {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (b.get(k) !== v) return false;
    return true;
  };

  function syncNow(animate: boolean): void {
    const next = boardCodes();
    if (sameCodes(next, committed)) return;
    committed = next;
    const prev = new Map<string, PieceCode3D>();
    for (const [sq, a] of actors) prev.set(sq, a.code);
    const plan = planSync(prev, next);
    if (!plan.moves.length && !plan.captures.length && !plan.spawns.length) return;
    if (!animate || plan.rebuild) {
      rebuildActors();
      invalidate();
      return;
    }
    const movers = plan.moves.map((m) => ({ m, a: actors.get(m.from)! }));
    const victims = new Map<string, Actor>();
    for (const c of plan.captures) {
      const v = actors.get(c.square);
      if (!v) continue;
      actors.delete(c.square);
      if (c.by) victims.set(c.by, v);
      else { dying.add(v); void fadeOutActor(v, 320, false); }
    }
    for (const { m } of movers) actors.delete(m.from);
    for (const { m, a } of movers) {
      a.square = m.to;
      actors.set(m.to, a);
      void runMove(a, m.to, { style: 'lift' }, host.reducedMotion(), victims.get(m.to) ?? null, m.promoteTo);
    }
    for (const s of plan.spawns) {
      const a = makeActor(s.code, s.square);
      actors.set(s.square, a);
      // Drop in from above with a small settle.
      const t = tween(420, (u) => {
        const y = 1.2 * (1 - u) ** 2;
        a.root.position.y = y;
        const sq = u > 0.85 ? Math.sin(Math.PI * (u - 0.85) / 0.15) * 0.05 : 0;
        a.body.scale.set(1 + sq, 1 - sq, 1 + sq);
        placeShadow(a, y);
      });
      a.stop = () => t.cancel();
    }
    invalidate();
  }

  function finishAll(): void {
    for (const a of [...dying]) removeActor(a);
    for (const [sq, a] of actors) snapActor(a, sq);
    particles.clear();
    shakeOffset.set(0, 0, 0);
  }

  // ── initial scene ──
  resize();
  if (!lastW) buildBoardGeometry();
  rebuildActors();
  setLit(0);

  let orbitLoop: { cancel: () => void } | null = null;
  function stopOrbit(): void {
    orbitLoop?.cancel();
    orbitLoop = null;
  }

  const engine: Engine = {
    async enter(o, reduced) {
      // `leaving`: exit() started while we were still entering — stop here
      // so the entrance never fights the exit (camera, canvas fade, DOM).
      const stale = () => disposed || leaving;
      await rasterBoard(true);
      if (stale()) return;
      const target = poseFrom({ ...DEFAULT_VIEW, ...o, target: o.target ?? 'center' }, topDown());
      target.yaw = o.yaw ?? DEFAULT_VIEW.yaw;
      if (reduced) {
        cam = target;
        setLit(1);
        invalidate();
        await fadeCanvas(0, 1, 380);
        if (stale()) return;
        hideDom();
        return;
      }
      cam = topDown();
      setLit(0);
      invalidate();
      // 1. Crossfade: identical squares, so only the pieces visibly change.
      await fadeCanvas(0, 1, o.crossfadeMs ?? 420);
      if (stale()) return;
      hideDom();
      // 2. Crane into the cinematic view while the board turns physical.
      await moveCamera(target, o.durationMs ?? 2400, 'in', 1);
    },

    async exit(o, reduced) {
      leaving = true;
      fadeMove?.cancel();
      stopOrbit();
      finishAll();
      if (!reduced) {
        const back = topDown();
        back.yaw = nearestYaw(0, cam.yaw);
        await moveCamera(back, o.durationMs ?? 1800, 'out', 0);
        if (disposed) return;
        cam = topDown();
      }
      setLit(0);
      invalidate();
      await wait(32);
      showDom();
      const shown = Number.parseFloat(canvas.style.opacity);
      await fadeCanvas(Number.isFinite(shown) ? shown : 1, 0, o.crossfadeMs ?? 380);
    },

    async view(o, reduced) {
      stopOrbit();
      const to = poseFrom(o, cam);
      if (reduced) { camMove?.cancel(); cam = to; invalidate(); return; }
      await moveCamera(to, o.durationMs ?? 1600);
    },

    async orbit(o, reduced) {
      stopOrbit();
      camMove?.cancel();
      const degrees = o.toYaw !== undefined ? o.toYaw - cam.yaw : o.degrees ?? 360;
      const per360 = o.durationMs !== undefined && o.toYaw === undefined && o.degrees === undefined ? o.durationMs : 9000;
      if (o.loop) {
        if (reduced) return;
        if (o.pitch !== undefined || o.zoom !== undefined) {
          void moveCamera(poseFrom({ pitch: o.pitch, zoom: o.zoom }, cam), 1400);
        }
        const speed = (Math.sign(degrees) || 1) * 360 / (o.durationMs ?? per360);
        let t = 0;
        let alive = true;
        const ticker: Ticker = (dt) => {
          if (!alive) return false;
          t += dt;
          cam = { ...cam, yaw: cam.yaw + speed * 1000 * dt * Math.min(1, t / 1.2) };
          return true;
        };
        tickers.add(ticker);
        invalidate();
        orbitLoop = { cancel: () => { alive = false; tickers.delete(ticker); } };
        return;
      }
      const to = poseFrom({ pitch: o.pitch, zoom: o.zoom }, cam);
      to.yaw = cam.yaw + degrees;
      if (reduced) { cam = to; invalidate(); return; }
      const ms = o.durationMs ?? Math.max(1200, (Math.abs(degrees) / 360) * 9000);
      await moveCamera(to, ms);
    },

    async focus(square, o, reduced) {
      stopOrbit();
      const to = poseFrom({ target: square, zoom: o.zoom ?? 2.6, pitch: o.pitch ?? 50, yaw: o.yaw }, cam);
      if (reduced) { camMove?.cancel(); cam = to; invalidate(); return; }
      await moveCamera(to, o.durationMs ?? 1500);
    },

    move(from, to, o, reduced) {
      const a = actors.get(from);
      if (!a || from === to) return Promise.resolve();
      const victim = actors.get(to) ?? null;
      actors.delete(from);
      if (victim) actors.delete(to);
      a.square = to;
      actors.set(to, a);
      return runMove(a, to, o, reduced, victim);
    },

    shake(o, reduced) {
      if (reduced && !o.force) return Promise.resolve();
      return shakeCamera(o.intensity ?? 0.08, o.durationMs ?? 420);
    },

    sync() {
      if (disposed) return;
      syncNow(true);
      const th = host.theme();
      slabMat.color.copy(shade(th.margin || th.darkSquare, 0.7));
      void rasterBoard(false);
      invalidate();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      tickers.clear();
      for (const settle of [...pendingTweens]) settle();
      pendingTweens.clear();
      ro?.disconnect();
      showDom();
      for (const a of [...actors.values(), ...dying]) removeActor(a);
      actors.clear();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry && !isTemplateGeometry(m.geometry)) m.geometry.dispose();
      });
      for (const m of [topLitMat, topFlatMat, slabMat, inlayMat, floorMat, aoMat]) m.dispose();
      for (const t of [boardTexHi, boardTexLo, aoTex, blobTex, ringTex]) t.dispose();
      blobGeo.dispose();
      particles.dispose();
      envRT.dispose();
      pmrem.dispose();
      key.shadow.map?.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      set.dispose();
    },
  };

  const templateGeos = new Set<THREE.BufferGeometry>();
  for (const t of set.templates.values()) {
    t.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) templateGeos.add(m.geometry); });
  }
  function isTemplateGeometry(g: THREE.BufferGeometry): boolean { return templateGeos.has(g); }

  // Attach last: if any setup above throws, no orphan canvas is left over the board.
  container.appendChild(canvas);
  return engine;
}
