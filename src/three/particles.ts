// Point-sprite particles for the WebGL board: dust, chips, embers, sparks.
// Two fixed-capacity pools (normal and additive blending), CPU-simulated,
// uploaded only while something is alive — idle cost is zero.

import * as THREE from 'three';

export interface ParticleSpec {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Seconds. */
  life: number;
  /** Diameter in squares at birth / at death. */
  size: number;
  sizeEnd?: number;
  color: THREE.ColorRepresentation;
  alpha?: number;
  /** Downward acceleration in squares/s². */
  gravity?: number;
  /** Velocity damping per second (0 = none). */
  drag?: number;
  /** Rest on the board (y = 0) instead of falling through it. */
  floor?: boolean;
}

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
uniform float uScale;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aSize * uScale / max(0.0001, -mv.z);
  vAlpha = aAlpha;
  vColor = aColor;
}`;

const FRAG = /* glsl */ `
uniform float uSoft;
varying float vAlpha;
varying vec3 vColor;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  float a = smoothstep(1.0, uSoft, d) * vAlpha;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}`;

class Pool {
  readonly points: THREE.Points;
  private n = 0;
  private readonly cap: number;
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly sim: Array<{ vx: number; vy: number; vz: number; age: number; life: number; s0: number; s1: number; a0: number; g: number; drag: number; floor: boolean }> = [];
  private readonly geo: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;

  constructor(cap: number, additive: boolean) {
    this.cap = cap;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 3);
    this.size = new Float32Array(cap);
    this.alpha = new Float32Array(cap);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 800 }, uSoft: { value: additive ? 0.0 : 0.15 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 20 : 19;
  }

  get alive(): number { return this.n; }

  spawn(s: ParticleSpec): void {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this.pos[i * 3] = s.x; this.pos[i * 3 + 1] = s.y; this.pos[i * 3 + 2] = s.z;
    const c = new THREE.Color(s.color);
    this.col[i * 3] = c.r; this.col[i * 3 + 1] = c.g; this.col[i * 3 + 2] = c.b;
    this.size[i] = s.size;
    this.alpha[i] = s.alpha ?? 1;
    this.sim[i] = {
      vx: s.vx, vy: s.vy, vz: s.vz, age: 0, life: Math.max(0.01, s.life),
      s0: s.size, s1: s.sizeEnd ?? s.size, a0: s.alpha ?? 1, g: s.gravity ?? 0, drag: s.drag ?? 0, floor: !!s.floor,
    };
  }

  step(dt: number): void {
    let i = 0;
    while (i < this.n) {
      const p = this.sim[i];
      p.age += dt;
      if (p.age >= p.life) {
        // Swap-remove with the last live particle.
        const last = --this.n;
        if (i !== last) {
          this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.col.copyWithin(i * 3, last * 3, last * 3 + 3);
          this.size[i] = this.size[last];
          this.alpha[i] = this.alpha[last];
          this.sim[i] = this.sim[last];
        }
        continue;
      }
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp; p.vz *= damp; p.vy = p.vy * damp - p.g * dt;
      this.pos[i * 3] += p.vx * dt;
      this.pos[i * 3 + 1] += p.vy * dt;
      this.pos[i * 3 + 2] += p.vz * dt;
      if (p.floor && this.pos[i * 3 + 1] < 0.01) {
        this.pos[i * 3 + 1] = 0.01;
        p.vy = Math.abs(p.vy) * 0.25;
        p.vx *= 0.6; p.vz *= 0.6;
      }
      const k = p.age / p.life;
      this.size[i] = p.s0 + (p.s1 - p.s0) * k;
      // Quick fade-in, long fade-out.
      this.alpha[i] = p.a0 * Math.min(1, k / 0.08) * (1 - k) ** 1.4;
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) {
      (this.geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  clear(): void {
    this.n = 0;
    this.geo.setDrawRange(0, 0);
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}

/** Dust / smoke / chips (normal blending) + embers / sparks (additive). */
export class Particles {
  readonly group = new THREE.Group();
  private readonly soft = new Pool(900, false);
  private readonly glow = new Pool(900, true);

  constructor() {
    this.group.add(this.soft.points, this.glow.points);
  }

  get alive(): boolean { return this.soft.alive + this.glow.alive > 0; }

  /** Pixels per square at distance 1 — call when the viewport or fov changes. */
  setScale(pxPerUnitAtOne: number): void {
    this.soft.material.uniforms.uScale.value = pxPerUnitAtOne;
    this.glow.material.uniforms.uScale.value = pxPerUnitAtOne;
  }

  emit(spec: ParticleSpec, additive = false): void {
    (additive ? this.glow : this.soft).spawn(spec);
  }

  step(dt: number): void {
    this.soft.step(dt);
    this.glow.step(dt);
  }

  clear(): void {
    this.soft.clear();
    this.glow.clear();
  }

  dispose(): void {
    this.soft.dispose();
    this.glow.dispose();
  }
}

// ── emitters (warm, physical palette) ──────────────────────────────────

// Dust is a warm mid-tone so it reads on light AND dark squares.
const DUST = ['#c9b28c', '#a88f6c', '#b89d77', '#d8c6a5'];
const CHIPS = ['#f5efe2', '#3a2c1f', '#c9973f', '#e9dcc3'];
const EMBERS = ['#e0662f', '#f3d27a', '#ff9a4a', '#fff3c4'];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T,>(arr: T[]) => arr[(Math.random() * arr.length) | 0];

/** A breath of dust pushed out from under a landing base. */
export function dustPuff(p: Particles, x: number, z: number, strength: number): void {
  const n = Math.round(10 + 26 * strength);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(0.22, 0.34);
    const v = rand(0.5, 1.4) * (0.6 + strength);
    p.emit({
      x: x + Math.cos(a) * r, y: rand(0.02, 0.08), z: z + Math.sin(a) * r,
      vx: Math.cos(a) * v, vy: rand(0.15, 0.55) * (0.5 + strength), vz: Math.sin(a) * v,
      life: rand(0.55, 1.1), size: rand(0.1, 0.18), sizeEnd: rand(0.35, 0.6) * (0.7 + strength * 0.6),
      color: pick(DUST), alpha: rand(0.3, 0.55), drag: 3.2, gravity: -0.15,
    });
  }
}

/** Slam / meteor impact: a fast dust ring, bouncing chips and (optionally) embers. */
export function impactBurst(p: Particles, x: number, z: number, strength: number, embers: boolean): void {
  const ring = Math.round(40 + 50 * strength);
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * Math.PI * 2 + rand(-0.05, 0.05);
    const v = rand(2.2, 4.2) * strength;
    p.emit({
      x: x + Math.cos(a) * 0.3, y: rand(0.03, 0.1), z: z + Math.sin(a) * 0.3,
      vx: Math.cos(a) * v, vy: rand(0.1, 0.5), vz: Math.sin(a) * v,
      life: rand(0.6, 1.2), size: rand(0.12, 0.2), sizeEnd: rand(0.5, 0.85),
      color: pick(DUST), alpha: rand(0.38, 0.62), drag: 3.6, gravity: -0.1,
    });
  }
  const chips = Math.round(16 + 20 * strength);
  for (let i = 0; i < chips; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(1.2, 3.4) * strength;
    p.emit({
      x, y: rand(0.05, 0.25), z,
      vx: Math.cos(a) * v, vy: rand(2.2, 4.6) * strength, vz: Math.sin(a) * v,
      life: rand(0.7, 1.3), size: rand(0.035, 0.07), sizeEnd: 0.03,
      color: pick(CHIPS), alpha: 0.95, gravity: 14, drag: 0.6, floor: true,
    });
  }
  if (!embers) return;
  for (let i = 0; i < 70 * strength; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(1.5, 5.5) * strength;
    p.emit({
      x, y: rand(0.05, 0.3), z,
      vx: Math.cos(a) * v, vy: rand(1.5, 5) * strength, vz: Math.sin(a) * v,
      life: rand(0.5, 1.2), size: rand(0.05, 0.11), sizeEnd: 0.01,
      color: pick(EMBERS), alpha: 1, gravity: 7, drag: 1.4, floor: true,
    }, true);
  }
}

/** A few embers shed from a falling meteor at (x, y, z). */
export function emberTrail(p: Particles, x: number, y: number, z: number, intensity: number): void {
  const n = Math.max(1, Math.round(4 * intensity));
  for (let i = 0; i < n; i++) {
    p.emit({
      x: x + rand(-0.15, 0.15), y: y + rand(-0.1, 0.3), z: z + rand(-0.15, 0.15),
      vx: rand(-0.4, 0.4), vy: rand(0.2, 0.9), vz: rand(-0.4, 0.4),
      life: rand(0.35, 0.8), size: rand(0.07, 0.16) * intensity, sizeEnd: 0.01,
      color: pick(EMBERS), alpha: 0.9, drag: 1.5, gravity: 1.5,
    }, true);
    // A thin warm haze: large, faint and overlapping so it reads as one wisp.
    p.emit({
      x: x + rand(-0.08, 0.08), y: y + rand(0, 0.2), z: z + rand(-0.08, 0.08),
      vx: rand(-0.15, 0.15), vy: rand(0.1, 0.35), vz: rand(-0.15, 0.15),
      life: rand(0.6, 1.0), size: rand(0.3, 0.45), sizeEnd: rand(0.8, 1.1),
      color: '#b9a383', alpha: rand(0.05, 0.09), drag: 2, gravity: -0.3,
    });
  }
}

/** Gold motes rising from a piece sinking away. */
export function goldMotes(p: Particles, x: number, z: number): void {
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = rand(0, 0.32);
    p.emit({
      x: x + Math.cos(a) * r, y: rand(0.02, 0.5), z: z + Math.sin(a) * r,
      vx: rand(-0.12, 0.12), vy: rand(0.35, 0.9), vz: rand(-0.12, 0.12),
      life: rand(0.8, 1.5), size: rand(0.04, 0.08), sizeEnd: 0.01,
      color: pick(['#f3d27a', '#fff3c4', '#c9973f']), alpha: 0.9, drag: 0.8,
    }, true);
  }
}
