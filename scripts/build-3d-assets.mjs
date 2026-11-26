// Builds assets/3d/staunton.glb — the Staunton pieces for `chessiro-canvas/3d`
// — from Poly Haven's CC0 "Chess Set" by Riley Queen.
//
//   1. Download the 2k glTF (chess_set_2k.gltf + chess_set.bin + textures/)
//      from https://polyhaven.com/a/chess_set into an empty directory.
//   2. node scripts/build-3d-assets.mjs --src <that directory> [--out assets/3d]
//
// What it does (no project dependencies; glTF Transform runs through npx):
//   - keeps ONE geometry per piece type (the white mesh; black shares it) and
//     drops the board, duplicates and unused UV sets;
//   - normalises scale so one board square = 1 unit, with every origin at
//     the centre of the piece's base (y = 0 is the felt);
//   - orients every mesh so the piece "faces" +Z (the knight's muzzle);
//   - writes two materials, "white" and "black" (base colour, packed ARM as
//     occlusion/roughness/metalness, OpenGL normal map);
//   - emits 12 named nodes: wK wQ wR wB wN wP bK bQ bR bB bN bP (meshes
//     "king_white", …), then `gltf-transform optimize` compresses geometry
//     with meshopt and textures to 1024px WebP.

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, def) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? def : argv[i + 1];
};

const SRC = arg('src');
const OUT = path.resolve(ROOT, arg('out', 'assets/3d'));
const TEXTURE_SIZE = Number(arg('texture-size', 1024));
if (!SRC) {
  console.error('usage: node scripts/build-3d-assets.mjs --src <poly haven chess_set 2k glTF dir> [--out assets/3d]');
  process.exit(1);
}
const gltfFile = fs.readdirSync(SRC).find((f) => f.endsWith('.gltf'));
if (!gltfFile) throw new Error(`no .gltf in ${SRC}`);
const src = JSON.parse(fs.readFileSync(path.join(SRC, gltfFile), 'utf8'));
const bin = fs.readFileSync(path.join(SRC, src.buffers[0].uri));

// ── accessor helpers ────────────────────────────────────────────────
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function readAccessor(index) {
  const a = src.accessors[index];
  const bv = src.bufferViews[a.bufferView];
  const T = COMP[a.componentType];
  const n = SIZE[a.type];
  const stride = bv.byteStride ?? 0;
  const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new T(a.count * n);
  if (!stride || stride === n * T.BYTES_PER_ELEMENT) {
    const view = new T(bin.buffer.slice(bin.byteOffset + base, bin.byteOffset + base + out.byteLength));
    out.set(view);
  } else {
    const dv = new DataView(bin.buffer, bin.byteOffset);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < n; k++) {
        const off = base + i * stride + k * T.BYTES_PER_ELEMENT;
        out[i * n + k] = T === Float32Array ? dv.getFloat32(off, true)
          : T === Uint32Array ? dv.getUint32(off, true)
            : T === Uint16Array ? dv.getUint16(off, true) : dv.getUint8(off);
      }
    }
  }
  return out;
}

// ── pick one white mesh per type ────────────────────────────────────
const TYPES = [['king', 'K'], ['queen', 'Q'], ['rook', 'R'], ['bishop', 'B'], ['knight', 'N'], ['pawn', 'P']];
const nodeFor = (type, color) => src.nodes.find((n) => new RegExp(`^piece_${type}_${color}(_01)?$`).test(n.name ?? ''));

// Square pitch of the source board (distance between neighbouring pawns).
const pawnA = nodeFor('pawn', 'white');
const pawnB = src.nodes.find((n) => n.name === 'piece_pawn_white_02');
const SQUARE = Math.hypot(pawnA.translation[0] - pawnB.translation[0], pawnA.translation[2] - pawnB.translation[2]);
const S = 1 / SQUARE;
console.log(`source square = ${(SQUARE * 1000).toFixed(2)} mm → scale ×${S.toFixed(3)}`);

// White pieces sit at -Z in the source and face +Z (toward black): that is
// already our canonical "faces +Z". Verify with the knight's muzzle.
const chunks = [];
let byteLength = 0;
const out = { accessors: [], bufferViews: [], meshes: [], nodes: [] };
function pushView(typed, target) {
  const pad = (4 - (byteLength % 4)) % 4;
  if (pad) { chunks.push(Buffer.alloc(pad)); byteLength += pad; }
  const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
  chunks.push(buf);
  out.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: buf.byteLength, target });
  byteLength += buf.byteLength;
  return out.bufferViews.length - 1;
}
function pushAccessor(typed, type, componentType, target, withBounds = false) {
  const bufferView = pushView(typed, target);
  const n = SIZE[type];
  const acc = { bufferView, componentType, count: typed.length / n, type };
  if (withBounds) {
    const min = Array(n).fill(Infinity);
    const max = Array(n).fill(-Infinity);
    for (let i = 0; i < typed.length; i += n) {
      for (let k = 0; k < n; k++) { min[k] = Math.min(min[k], typed[i + k]); max[k] = Math.max(max[k], typed[i + k]); }
    }
    acc.min = min; acc.max = max;
  }
  out.accessors.push(acc);
  return out.accessors.length - 1;
}

const report = [];
const meshIndex = {};
for (const [type, letter] of TYPES) {
  const node = nodeFor(type, 'white');
  if (!node) throw new Error(`missing white ${type}`);
  const mesh = src.meshes[node.mesh];
  // Base centre: centroid of the vertices in the bottom 6% of the height
  // (the felt ring), so overhangs like the knight's head don't shift it.
  const all = mesh.primitives.map((p) => readAccessor(p.attributes.POSITION));
  let minY = Infinity; let maxY = -Infinity;
  for (const pos of all) for (let i = 1; i < pos.length; i += 3) { minY = Math.min(minY, pos[i]); maxY = Math.max(maxY, pos[i]); }
  const cut = minY + (maxY - minY) * 0.06;
  let bx0 = Infinity; let bx1 = -Infinity; let bz0 = Infinity; let bz1 = -Infinity;
  for (const pos of all) {
    for (let i = 0; i < pos.length; i += 3) {
      if (pos[i + 1] > cut) continue;
      bx0 = Math.min(bx0, pos[i]); bx1 = Math.max(bx1, pos[i]);
      bz0 = Math.min(bz0, pos[i + 2]); bz1 = Math.max(bz1, pos[i + 2]);
    }
  }
  const cx = (bx0 + bx1) / 2;
  const cz = (bz0 + bz1) / 2;
  const prims = [];
  let zMin = Infinity; let zMax = -Infinity;
  for (let pi = 0; pi < mesh.primitives.length; pi++) {
    const p = mesh.primitives[pi];
    const pos = all[pi];
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] = (pos[i] - cx) * S;
      pos[i + 1] = (pos[i + 1] - minY) * S;
      pos[i + 2] = (pos[i + 2] - cz) * S;
      zMin = Math.min(zMin, pos[i + 2]); zMax = Math.max(zMax, pos[i + 2]);
    }
    const normal = readAccessor(p.attributes.NORMAL);
    const uv = readAccessor(p.attributes.TEXCOORD_0);
    let idx = readAccessor(p.indices);
    if (!(idx instanceof Uint32Array) && !(idx instanceof Uint16Array)) idx = Uint32Array.from(idx);
    prims.push({
      attributes: {
        POSITION: pushAccessor(pos, 'VEC3', 5126, 34962, true),
        NORMAL: pushAccessor(normal, 'VEC3', 5126, 34962),
        TEXCOORD_0: pushAccessor(uv, 'VEC2', 5126, 34962),
      },
      indices: pushAccessor(idx, 'SCALAR', idx instanceof Uint16Array ? 5123 : 5125, 34963),
    });
  }
  if (type === 'knight' && !(zMax > -zMin)) throw new Error('knight is not facing +Z');
  for (const [color, mat] of [['white', 0], ['black', 1]]) {
    out.meshes.push({ name: `${type}_${color}`, primitives: prims.map((p) => ({ ...p, material: mat })) });
    meshIndex[`${color[0]}${letter}`] = out.meshes.length - 1;
  }
  const w = (bx1 - bx0) * S;
  report.push(`${type.padEnd(6)} height ${((maxY - minY) * S).toFixed(3)} sq, base Ø ${w.toFixed(3)} sq`);
}
console.log(report.join('\n'));

for (const [code, mesh] of Object.entries(meshIndex)) out.nodes.push({ name: code, mesh });

// ── textures + materials ────────────────────────────────────────────
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc3d-'));
const texDir = path.join(tmp, 'textures');
fs.mkdirSync(texDir);
const imageByName = (name) => {
  const i = src.images.findIndex((im) => im.name === name || (im.uri ?? '').includes(name));
  if (i < 0) throw new Error(`missing image ${name}`);
  return src.images[i];
};
const images = [];
const textures = [];
function tex(name) {
  const im = imageByName(name);
  const file = path.basename(im.uri);
  fs.copyFileSync(path.join(SRC, im.uri), path.join(texDir, file));
  images.push({ name, uri: `textures/${file}`, mimeType: im.mimeType ?? 'image/jpeg' });
  textures.push({ sampler: 0, source: images.length - 1 });
  return textures.length - 1;
}
const materials = ['white', 'black'].map((color) => {
  const diff = tex(`chess_set_pieces_${color}_diff`);
  const arm = tex(`chess_set_pieces_${color}_rough`);
  const nor = tex(`chess_set_pieces_${color}_nor_gl`);
  return {
    name: color,
    pbrMetallicRoughness: {
      baseColorTexture: { index: diff },
      metallicRoughnessTexture: { index: arm },
      metallicFactor: 0,
      roughnessFactor: 1,
    },
    occlusionTexture: { index: arm },
    normalTexture: { index: nor },
  };
});

const gltf = {
  asset: {
    version: '2.0',
    generator: 'chessiro-canvas scripts/build-3d-assets.mjs',
    copyright: 'CC0 — "Chess Set" by Riley Queen, Poly Haven (polyhaven.com/a/chess_set)',
    extras: { square: 1, facing: '+Z', origin: 'base centre' },
  },
  scene: 0,
  scenes: [{ name: 'staunton', nodes: out.nodes.map((_, i) => i) }],
  nodes: out.nodes,
  meshes: out.meshes,
  materials,
  textures,
  images,
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  accessors: out.accessors,
  bufferViews: out.bufferViews,
  buffers: [{ uri: 'staunton.bin', byteLength }],
};
fs.writeFileSync(path.join(tmp, 'staunton.bin'), Buffer.concat(chunks));
fs.writeFileSync(path.join(tmp, 'staunton.gltf'), JSON.stringify(gltf));

fs.mkdirSync(OUT, { recursive: true });
const glb = path.join(OUT, 'staunton.glb');
execFileSync('npx', [
  '--yes', '@gltf-transform/cli@4', 'optimize', path.join(tmp, 'staunton.gltf'), glb,
  '--compress', 'meshopt',
  '--texture-compress', 'webp',
  '--texture-size', String(TEXTURE_SIZE),
  '--flatten', 'false',
  '--join', 'false',
  '--instance', 'false',
  '--palette', 'false',
  '--simplify', 'false',
], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });

fs.writeFileSync(path.join(OUT, 'LICENSE-staunton.txt'), `staunton.glb — Staunton chess pieces for chessiro-canvas/3d

Source: "Chess Set" by Riley Queen
        https://polyhaven.com/a/chess_set
Licence: CC0 1.0 Universal (public domain dedication)
         https://creativecommons.org/publicdomain/zero/1.0/

Poly Haven assets are CC0: free for any use, commercial included, no
attribution required. We credit the author anyway — thank you, Riley Queen
and Poly Haven.

Modifications (scripts/build-3d-assets.mjs): board and duplicate pieces
removed; one geometry per piece type shared by both colours; rescaled so a
board square is 1 unit with origins at the base centre; textures resized to
${TEXTURE_SIZE}px WebP; geometry compressed with meshopt.
`);
const kb = (fs.statSync(glb).size / 1024).toFixed(0);
console.log(`wrote ${path.relative(ROOT, glb)} (${kb} KB)`);
