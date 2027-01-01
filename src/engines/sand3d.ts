/**
 * A 3D sandbox: pour, dig and sculpt sand in a tray.
 *
 * The pile is a heightfield. Falling grains are real particles with gravity
 * and wind; when one lands it adds a little height to the cell it hit and
 * paints that cell its colour. Every frame the pile relaxes: wherever the
 * slope between two neighbours is steeper than the angle of repose, sand
 * slides downhill, carrying its colour with it. That one rule is what makes
 * cones, ridges and avalanches look like sand.
 *
 * Plain WebGL1: a lit mesh for the pile, point sprites for the grains.
 */

import { GLResources } from "./glResources";

export type SandParams = {
  tool: "pour" | "dig" | "orbit";
  rate: number;
  grain: number;
  spread: number;
  wind: number;
  gravity: number;
  repose: number;
  palette: "desert" | "layers" | "brand" | "glass" | "volcanic";
  edges: "walls" | "spill";
  autoPour: boolean;
  autoRotate: boolean;
  /** How much an uploaded picture's light areas stand up from the tray. */
  relief: number;
};

export const DEFAULT_SAND: SandParams = {
  tool: "pour",
  rate: 900,
  grain: 1,
  spread: 0.04,
  wind: 0,
  gravity: 2.2,
  repose: 33,
  palette: "layers",
  edges: "walls",
  autoPour: true,
  autoRotate: true,
  relief: 1,
};

// ── Tiny matrix kit (column-major, like GL) ─────────────────────────────
type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const perspective = (fov: number, aspect: number, near: number, far: number) => {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
};
const lookAt = (eye: V3, target: V3, up: V3) => {
  const z = norm(sub(eye, target));
  const x = norm(cross(up, z));
  const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
};
const mul = (a: Float32Array, b: Float32Array) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
};

// ── Shaders ─────────────────────────────────────────────────────────────
const MESH_VS = `
attribute vec3 aPos; attribute vec3 aNorm; attribute vec3 aCol;
uniform mat4 uVP;
varying vec3 vNorm; varying vec3 vCol; varying vec3 vPos;
void main() { vNorm = aNorm; vCol = aCol; vPos = aPos; gl_Position = uVP * vec4(aPos, 1.0); }`;
const MESH_FS = `
precision highp float;
varying vec3 vNorm; varying vec3 vCol; varying vec3 vPos;
uniform vec3 uLight; uniform vec3 uEye;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main() {
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, normalize(uLight)), 0.0);
  // Grain: a fine speckle so the surface reads as sand, not plastic.
  float g = hash(floor(vPos * 420.0));
  vec3 base = vCol * (0.86 + 0.22 * g);
  vec3 v = normalize(uEye - vPos);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.18;
  vec3 col = base * (0.32 + 0.78 * diff) + rim;
  // Soft occlusion in the creases.
  col *= 0.75 + 0.25 * smoothstep(0.2, 0.9, n.y);
  gl_FragColor = vec4(col, 1.0);
}`;
const PT_VS = `
attribute vec3 aPos; attribute vec3 aCol;
uniform mat4 uVP; uniform float uSize; uniform float uScale;
varying vec3 vCol;
void main() {
  vCol = aCol;
  vec4 p = uVP * vec4(aPos, 1.0);
  gl_Position = p;
  gl_PointSize = max(1.0, uSize * uScale / p.w);
}`;
const PT_FS = `
precision mediump float;
varying vec3 vCol;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  if (dot(d, d) > 0.25) discard;
  gl_FragColor = vec4(vCol * (1.0 - length(d) * 0.6), 1.0);
}`;
const BG_VS = `attribute vec2 a; varying vec2 v; void main(){ v = a * 0.5 + 0.5; gl_Position = vec4(a, 0.999, 1.0); }`;
const BG_FS = `precision mediump float; varying vec2 v; uniform vec3 uTop; uniform vec3 uBottom;
void main(){ vec3 c = mix(uBottom, uTop, v.y); float vg = smoothstep(1.2, 0.3, length(v - vec2(0.5, 0.55))); gl_FragColor = vec4(c * (0.55 + 0.45 * vg), 1.0); }`;

// ── Colours ─────────────────────────────────────────────────────────────
const hsl = (h: number, s: number, l: number): V3 => {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
};

const BRAND: V3[] = [
  [0.78, 0.42, 0.3],
  [0.85, 0.66, 0.3],
  [0.35, 0.7, 0.68],
  [0.55, 0.42, 0.85],
];

const grainColor = (palette: SandParams["palette"], t: number): V3 => {
  const j = (Math.random() - 0.5) * 0.08;
  switch (palette) {
    case "desert": {
      const base: V3 = Math.random() < 0.15 ? [0.72, 0.5, 0.32] : [0.86, 0.7, 0.48];
      return [base[0] + j, base[1] + j, base[2] + j];
    }
    case "layers": {
      // The colour drifts slowly, so pouring builds bands like sand art in a bottle.
      const c = hsl((t * 0.035) % 1, 0.62, 0.58);
      return [c[0] + j, c[1] + j, c[2] + j];
    }
    case "brand": {
      const c = BRAND[Math.floor(t * 0.25) % BRAND.length];
      return [c[0] + j, c[1] + j, c[2] + j];
    }
    case "glass":
      return Math.random() < 0.3 ? [0.55 + j, 0.75 + j, 0.95] : [0.9 + j, 0.93 + j, 0.97];
    case "volcanic":
      return Math.random() < 0.08 ? [0.95, 0.42 + j, 0.12] : [0.16 + j, 0.15 + j, 0.17 + j];
  }
};

const BASE: V3 = [0.26, 0.22, 0.2];

export class Sand3D {
  private gl: WebGLRenderingContext;
  private n: number;
  private cell: number;
  private h: Float32Array;
  private col: Float32Array;
  private verts: Float32Array;
  private normals: Float32Array;
  private colors: Float32Array;
  private idxCount: number;
  private cap: number;
  private gp: Float32Array; // grain positions
  private gv: Float32Array; // grain velocities
  private gc: Float32Array; // grain colours
  private alive = 0;
  private resources: GLResources;
  private progs: { mesh: WebGLProgram; pts: WebGLProgram; bg: WebGLProgram };
  private bufs: Record<string, WebGLBuffer>;
  private raf = 0;
  private running = false;
  private disposed = false;
  private imageRequest = 0;
  private last = 0;
  private t = 0;
  private emitAcc = 0;
  private yaw = 0.7;
  private pitch = 0.62;
  private dist = 3.1;
  private aim: { x: number; z: number; y: number } | null = null;
  private down = false;
  private lastPtr: { x: number; y: number } | null = null;
  // An uploaded picture, as a target the sand builds towards.
  private targetH: Float32Array | null = null;
  private targetCol: Float32Array | null = null;
  private targetCells: Int32Array | null = null;
  private building = false;
  private progress = 0;
  params: SandParams;

  constructor(private canvas: HTMLCanvasElement, params: SandParams, lite: boolean) {
    const gl = canvas.getContext("webgl", { antialias: !lite, alpha: false });
    if (!gl) throw new Error("no webgl");
    this.gl = gl;
    this.resources = new GLResources(gl);
    this.params = params;
    this.n = lite ? 72 : 120;
    this.cell = 2 / (this.n - 1);
    const N = this.n * this.n;
    this.h = new Float32Array(N);
    this.col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) this.col.set(BASE, i * 3);
    this.verts = new Float32Array(N * 3);
    this.normals = new Float32Array(N * 3);
    this.colors = new Float32Array(N * 3);
    this.cap = lite ? 5000 : 16000;
    this.gp = new Float32Array(this.cap * 3);
    this.gv = new Float32Array(this.cap * 3);
    this.gc = new Float32Array(this.cap * 3);

    try {
      const prog = (vs: string, fs: string) => this.resources.program(vs, fs);
      this.progs = { mesh: prog(MESH_VS, MESH_FS), pts: prog(PT_VS, PT_FS), bg: prog(BG_VS, BG_FS) };

      const buf = () => this.resources.buffer();
      this.bufs = { pos: buf(), nrm: buf(), col: buf(), idx: buf(), gpos: buf(), gcol: buf(), bg: buf() };
      const idx: number[] = [];
      for (let z = 0; z < this.n - 1; z++)
        for (let x = 0; x < this.n - 1; x++) {
          const a = z * this.n + x;
          idx.push(a, a + this.n, a + 1, a + 1, a + this.n, a + this.n + 1);
        }
      this.idxCount = idx.length;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufs.idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      for (const k of ["pos", "nrm", "col"]) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[k]);
        gl.bufferData(gl.ARRAY_BUFFER, N * 3 * 4, gl.DYNAMIC_DRAW);
      }
      for (const k of ["gpos", "gcol"]) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[k]);
        gl.bufferData(gl.ARRAY_BUFFER, this.cap * 3 * 4, gl.DYNAMIC_DRAW);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs.bg);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enable(gl.DEPTH_TEST);
      this.resize();
    } catch (error) {
      this.resources.destroy();
      throw error;
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    this.canvas.height = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
  }

  /** Empty the tray. */
  clear() {
    this.h.fill(0);
    for (let i = 0; i < this.n * this.n; i++) this.col.set(BASE, i * 3);
    this.alive = 0;
  }

  /**
   * Turn a picture into a sand painting. The picture is fitted into the tray;
   * each cell gets the picture's colour and a height from its brightness
   * (blurred, so the relief stays gentle enough to hold its shape). Then the
   * tray is cleared and grains rain down onto every cell until it is built.
   * The image never leaves the visitor's browser.
   */
  async loadImage(file: Blob) {
    if (this.disposed) throw new Error("Effect has been destroyed");
    const request = ++this.imageRequest;
    const bmp = await createImageBitmap(file);
    if (this.disposed || request !== this.imageRequest) {
      bmp.close();
      throw new Error("Image loading was superseded");
    }
    const n = this.n;
    const c = document.createElement("canvas");
    c.width = c.height = n;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const s = Math.min(n / bmp.width, n / bmp.height);
    const w = bmp.width * s;
    const hgt = bmp.height * s;
    // Canvas row 0 (top of the picture) maps to the far edge of the tray, so
    // seen from the front the picture reads the right way up.
    ctx.drawImage(bmp, (n - w) / 2, (n - hgt) / 2, w, hgt);
    bmp.close();
    const px = ctx.getImageData(0, 0, n, n).data;

    const lum = new Float32Array(n * n);
    const col = new Float32Array(n * n * 3);
    const cells: number[] = [];
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const k = z * n + x;
        const o = (z * n + x) * 4;
        if (px[o + 3] < 128) continue;
        const r = px[o] / 255;
        const g = px[o + 1] / 255;
        const b = px[o + 2] / 255;
        col.set([r, g, b], k * 3);
        lum[k] = 0.3 * r + 0.59 * g + 0.11 * b;
        cells.push(k);
      }
    // Two box-blur passes soften hard edges into slopes sand can hold.
    let a = lum;
    for (let pass = 0; pass < 2; pass++) {
      const out = new Float32Array(n * n);
      for (let z = 0; z < n; z++)
        for (let x = 0; x < n; x++) {
          let sum = 0;
          let cnt = 0;
          for (let dz = -1; dz <= 1; dz++)
            for (let dx = -1; dx <= 1; dx++) {
              const X = x + dx;
              const Z = z + dz;
              if (X < 0 || Z < 0 || X >= n || Z >= n) continue;
              sum += a[Z * n + X];
              cnt++;
            }
          out[z * n + x] = sum / cnt;
        }
      a = out;
    }
    const target = new Float32Array(n * n);
    const inImage = new Uint8Array(n * n);
    for (const k of cells) inImage[k] = 1;
    for (let k = 0; k < n * n; k++) target[k] = inImage[k] ? 0.02 + a[k] * 0.035 * this.params.relief : 0;

    this.clear();
    this.targetH = target;
    this.targetCol = col;
    this.targetCells = Int32Array.from(cells);
    this.progress = 0;
    this.building = cells.length > 0;
    // Face the picture square on, from a little above.
    this.yaw = 0;
    this.pitch = 0.95;
    this.dist = 2.9;
  }

  /** 0..1 while a picture is being built, 1 when done, -1 when there is none. */
  buildProgress() {
    if (!this.targetCells) return -1;
    return this.building ? this.progress : 1;
  }

  /** Rain grains onto cells still below the picture's height. */
  private buildStep(dt: number) {
    if (!this.targetH || !this.targetCol || !this.targetCells) return;
    const cells = this.targetCells;
    const want = Math.floor((this.cap > 8000 ? 9000 : 3500) * dt);
    let spawned = 0;
    for (let tries = 0; tries < want * 4 && spawned < want && this.alive < this.cap; tries++) {
      const k = cells[Math.floor(Math.random() * cells.length)];
      if (this.h[k] >= this.targetH[k]) continue;
      const x = k % this.n;
      const z = Math.floor(k / this.n);
      const g = this.alive++;
      this.gp[g * 3] = -1 + x * this.cell + (Math.random() - 0.5) * this.cell * 0.6;
      this.gp[g * 3 + 1] = this.targetH[k] + 0.35 + Math.random() * 0.25;
      this.gp[g * 3 + 2] = -1 + z * this.cell + (Math.random() - 0.5) * this.cell * 0.6;
      this.gv[g * 3] = 0;
      this.gv[g * 3 + 1] = -0.4;
      this.gv[g * 3 + 2] = 0;
      const j = (Math.random() - 0.5) * 0.05;
      this.gc[g * 3] = this.targetCol[k * 3] + j;
      this.gc[g * 3 + 1] = this.targetCol[k * 3 + 1] + j;
      this.gc[g * 3 + 2] = this.targetCol[k * 3 + 2] + j;
      spawned++;
    }
    // Progress: sample a few hundred cells rather than scanning all of them.
    let done = 0;
    const sample = Math.min(400, cells.length);
    for (let i = 0; i < sample; i++) {
      const k = cells[Math.floor(Math.random() * cells.length)];
      if (this.h[k] >= this.targetH[k] * 0.97) done++;
    }
    this.progress = this.progress * 0.9 + (done / sample) * 0.1;
    if (this.progress > 0.985 && this.alive === 0) this.building = false;
  }

  // ── Camera ────────────────────────────────────────────────────────────
  private eye(): V3 {
    const cp = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * cp * this.dist, 0.15 + Math.sin(this.pitch) * this.dist, Math.cos(this.yaw) * cp * this.dist];
  }
  private target: V3 = [0, 0.15, 0];

  /** Where a screen point lands on the sand, by marching the view ray. */
  private pick(px: number, py: number) {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const x = (px / w) * 2 - 1;
    const y = 1 - (py / h) * 2;
    const eye = this.eye();
    const f = norm(sub(this.target, eye));
    const r = norm(cross(f, [0, 1, 0]));
    const u = cross(r, f);
    const th = Math.tan(Math.PI / 8);
    const aspect = w / h;
    const d = norm([f[0] + r[0] * x * th * aspect + u[0] * y * th, f[1] + r[1] * x * th * aspect + u[1] * y * th, f[2] + r[2] * x * th * aspect + u[2] * y * th]);
    for (let t = 0; t < 12; t += 0.01) {
      const p: V3 = [eye[0] + d[0] * t, eye[1] + d[1] * t, eye[2] + d[2] * t];
      if (Math.abs(p[0]) <= 1 && Math.abs(p[2]) <= 1 && p[1] <= this.heightAt(p[0], p[2])) return { x: p[0], z: p[2], y: p[1] };
      if (p[1] < -0.5) break;
    }
    // Missed the tray: use the floor plane, clamped to the tray.
    if (d[1] < 0) {
      const t = -eye[1] / d[1];
      return { x: Math.max(-1, Math.min(1, eye[0] + d[0] * t)), z: Math.max(-1, Math.min(1, eye[2] + d[2] * t)), y: 0 };
    }
    return null;
  }

  private idx(x: number, z: number) {
    const i = Math.max(0, Math.min(this.n - 1, Math.round((x + 1) / this.cell)));
    const j = Math.max(0, Math.min(this.n - 1, Math.round((z + 1) / this.cell)));
    return j * this.n + i;
  }
  private heightAt(x: number, z: number) {
    return this.h[this.idx(x, z)];
  }

  // ── Input ─────────────────────────────────────────────────────────────
  pointerDown(x: number, y: number) {
    this.down = true;
    this.lastPtr = { x, y };
    if (this.params.tool !== "orbit") this.aim = this.pick(x, y);
  }
  pointerMove(x: number, y: number) {
    if (this.down && this.lastPtr && this.params.tool === "orbit") {
      this.yaw -= (x - this.lastPtr.x) * 0.008;
      this.pitch = Math.max(0.15, Math.min(1.45, this.pitch + (y - this.lastPtr.y) * 0.006));
    } else if (this.down) this.aim = this.pick(x, y);
    this.lastPtr = { x, y };
  }
  pointerUp() {
    this.down = false;
    this.aim = null;
  }
  wheel(dy: number) {
    this.dist = Math.max(1.6, Math.min(6, this.dist * (1 + dy * 0.001)));
  }

  // ── Simulation ────────────────────────────────────────────────────────
  private emit(x: number, z: number, y: number, count: number) {
    const p = this.params;
    for (let k = 0; k < count && this.alive < this.cap; k++) {
      const i = this.alive++;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * p.spread;
      this.gp[i * 3] = x + Math.cos(a) * r;
      this.gp[i * 3 + 1] = y + Math.random() * 0.05;
      this.gp[i * 3 + 2] = z + Math.sin(a) * r;
      this.gv[i * 3] = (Math.random() - 0.5) * 0.05;
      this.gv[i * 3 + 1] = -0.2 - Math.random() * 0.2;
      this.gv[i * 3 + 2] = (Math.random() - 0.5) * 0.05;
      this.gc.set(grainColor(p.palette, this.t), i * 3);
    }
  }

  /** Scoop sand out under the pointer and fling it up as loose grains. */
  private dig(x: number, z: number, dt: number) {
    const R = 0.12;
    const cx = Math.round((x + 1) / this.cell);
    const cz = Math.round((z + 1) / this.cell);
    const rc = Math.ceil(R / this.cell);
    let flung = 0;
    for (let j = -rc; j <= rc; j++)
      for (let i = -rc; i <= rc; i++) {
        const X = cx + i;
        const Z = cz + j;
        if (X < 0 || Z < 0 || X >= this.n || Z >= this.n) continue;
        const d = Math.hypot(i, j) * this.cell;
        if (d > R) continue;
        const k = Z * this.n + X;
        const take = Math.min(this.h[k], dt * 0.35 * (1 - d / R));
        if (take <= 0) continue;
        this.h[k] -= take;
        if (Math.random() < take * 400 && this.alive < this.cap && flung < 60) {
          const g = this.alive++;
          flung++;
          const wx = -1 + X * this.cell;
          const wz = -1 + Z * this.cell;
          this.gp.set([wx, this.h[k] + 0.01, wz], g * 3);
          const a = Math.atan2(wz - z, wx - x);
          this.gv.set([Math.cos(a) * (0.4 + Math.random() * 0.5), 0.6 + Math.random() * 0.8, Math.sin(a) * (0.4 + Math.random() * 0.5)], g * 3);
          this.gc.set(this.col.subarray(k * 3, k * 3 + 3), g * 3);
        }
      }
  }

  private updateGrains(dt: number) {
    const p = this.params;
    const dh = 0.003 * p.grain;
    const spill = p.edges === "spill";
    for (let i = this.alive - 1; i >= 0; i--) {
      const o = i * 3;
      this.gv[o] += p.wind * 0.6 * dt;
      this.gv[o + 1] -= p.gravity * dt;
      this.gp[o] += this.gv[o] * dt;
      this.gp[o + 1] += this.gv[o + 1] * dt;
      this.gp[o + 2] += this.gv[o + 2] * dt;
      let x = this.gp[o];
      let z = this.gp[o + 2];
      const out = Math.abs(x) > 1 || Math.abs(z) > 1;
      if (out && !spill) {
        x = Math.max(-1, Math.min(1, x));
        z = Math.max(-1, Math.min(1, z));
        this.gp[o] = x;
        this.gp[o + 2] = z;
        this.gv[o] *= -0.3;
        this.gv[o + 2] *= -0.3;
      }
      let dead = out && spill && this.gp[o + 1] < -0.8;
      if (!out) {
        const k = this.idx(x, z);
        if (this.gp[o + 1] <= this.h[k]) {
          this.h[k] += dh;
          this.col[k * 3] = this.gc[o];
          this.col[k * 3 + 1] = this.gc[o + 1];
          this.col[k * 3 + 2] = this.gc[o + 2];
          dead = true;
        }
      }
      if (dead) {
        const lastI = --this.alive;
        if (i !== lastI) {
          this.gp.copyWithin(o, lastI * 3, lastI * 3 + 3);
          this.gv.copyWithin(o, lastI * 3, lastI * 3 + 3);
          this.gc.copyWithin(o, lastI * 3, lastI * 3 + 3);
        }
      }
    }
  }

  /** Slide sand off any slope steeper than the angle of repose. */
  private relax() {
    const n = this.n;
    const max = this.cell * Math.tan((this.params.repose * Math.PI) / 180);
    const maxD = max * Math.SQRT2;
    const spill = this.params.edges === "spill";
    const h = this.h;
    const NB = [
      [1, 0, max],
      [-1, 0, max],
      [0, 1, max],
      [0, -1, max],
      [1, 1, maxD],
      [-1, -1, maxD],
      [1, -1, maxD],
      [-1, 1, maxD],
    ] as const;
    for (let pass = 0; pass < 3; pass++) {
      const flip = (pass + Math.floor(this.t * 60)) % 2 === 1;
      for (let jj = 0; jj < n; jj++) {
        const z = flip ? n - 1 - jj : jj;
        for (let ii = 0; ii < n; ii++) {
          const x = flip ? n - 1 - ii : ii;
          const k = z * n + x;
          let best = -1;
          let bestD = 0;
          for (const [dx, dz, lim] of NB) {
            const X = x + dx;
            const Z = z + dz;
            const inside = X >= 0 && Z >= 0 && X < n && Z < n;
            if (!inside && !spill) continue;
            const hn = inside ? h[Z * n + X] : -1;
            const d = h[k] - hn - lim;
            if (d > bestD) {
              bestD = d;
              best = inside ? Z * n + X : -2;
            }
          }
          if (best === -1) continue;
          const move = Math.min(h[k], bestD * 0.5);
          h[k] -= move;
          if (best >= 0) {
            h[best] += move;
            this.col[best * 3] = this.col[k * 3];
            this.col[best * 3 + 1] = this.col[k * 3 + 1];
            this.col[best * 3 + 2] = this.col[k * 3 + 2];
          }
          if (h[k] <= 0.0001) {
            h[k] = 0;
            this.col.set(BASE, k * 3);
          }
        }
      }
    }
  }

  private step(dt: number) {
    const p = this.params;
    this.t += dt;
    // Hold still while a picture builds, so it can be watched coming in.
    if (p.autoRotate && !this.building && !(this.down && p.tool === "orbit")) this.yaw += dt * 0.12;

    // Where sand comes from this frame.
    let src: { x: number; z: number; y: number } | null = null;
    if (this.down && this.aim && p.tool === "pour") src = { x: this.aim.x, z: this.aim.z, y: this.aim.y + 0.7 };
    else if (!this.down && p.autoPour && !this.targetCells) {
      // Wander slowly, pausing at a few spots, so it builds cones rather than a smear.
      const slot = Math.floor(this.t / 7);
      const tx = Math.sin(slot * 2.39) * 0.55;
      const tz = Math.cos(slot * 1.71) * 0.55;
      src = { x: tx + Math.sin(this.t * 0.5) * 0.04, z: tz + Math.cos(this.t * 0.5) * 0.04, y: 0.9 };
    }
    if (this.down && this.aim && p.tool === "dig") this.dig(this.aim.x, this.aim.z, dt);

    if (this.building) this.buildStep(dt);

    if (src) {
      this.emitAcc += p.rate * dt;
      const n = Math.floor(this.emitAcc);
      this.emitAcc -= n;
      this.emit(src.x, src.z, src.y, n);
    }
    this.updateGrains(dt);
    this.relax();
  }

  // ── Drawing ───────────────────────────────────────────────────────────
  private draw() {
    const gl = this.gl;
    const n = this.n;
    const N = n * n;
    for (let z = 0; z < n; z++)
      for (let x = 0; x < n; x++) {
        const k = z * n + x;
        this.verts[k * 3] = -1 + x * this.cell;
        this.verts[k * 3 + 1] = this.h[k];
        this.verts[k * 3 + 2] = -1 + z * this.cell;
        const hl = this.h[z * n + Math.max(0, x - 1)];
        const hr = this.h[z * n + Math.min(n - 1, x + 1)];
        const hd = this.h[Math.max(0, z - 1) * n + x];
        const hu = this.h[Math.min(n - 1, z + 1) * n + x];
        const nv = norm([hl - hr, 2 * this.cell, hd - hu]);
        this.normals.set(nv, k * 3);
      }
    this.colors.set(this.col);

    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.05, 0.05, 0.07, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Background gradient.
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progs.bg);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs.bg);
    const aBg = gl.getAttribLocation(this.progs.bg, "a");
    gl.enableVertexAttribArray(aBg);
    gl.vertexAttribPointer(aBg, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3f(gl.getUniformLocation(this.progs.bg, "uTop"), 0.11, 0.12, 0.17);
    gl.uniform3f(gl.getUniformLocation(this.progs.bg, "uBottom"), 0.03, 0.03, 0.05);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(aBg);
    gl.enable(gl.DEPTH_TEST);

    const eye = this.eye();
    const vp = mul(perspective(Math.PI / 4, this.canvas.width / Math.max(1, this.canvas.height), 0.05, 50), lookAt(eye, this.target, [0, 1, 0]));

    // The pile.
    const mp = this.progs.mesh;
    gl.useProgram(mp);
    gl.uniformMatrix4fv(gl.getUniformLocation(mp, "uVP"), false, vp);
    gl.uniform3f(gl.getUniformLocation(mp, "uLight"), 0.5, 0.9, 0.35);
    gl.uniform3f(gl.getUniformLocation(mp, "uEye"), eye[0], eye[1], eye[2]);
    const attrs: [string, string][] = [["aPos", "pos"], ["aNorm", "nrm"], ["aCol", "col"]];
    const data: Record<string, Float32Array> = { pos: this.verts, nrm: this.normals, col: this.colors };
    const enabled: number[] = [];
    for (const [name, key] of attrs) {
      const loc = gl.getAttribLocation(mp, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs[key]);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data[key].subarray(0, N * 3));
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
      enabled.push(loc);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufs.idx);
    gl.drawElements(gl.TRIANGLES, this.idxCount, gl.UNSIGNED_SHORT, 0);
    for (const l of enabled) gl.disableVertexAttribArray(l);

    // Falling grains.
    if (this.alive > 0) {
      const pp = this.progs.pts;
      gl.useProgram(pp);
      gl.uniformMatrix4fv(gl.getUniformLocation(pp, "uVP"), false, vp);
      gl.uniform1f(gl.getUniformLocation(pp, "uSize"), 0.012 * this.params.grain);
      gl.uniform1f(gl.getUniformLocation(pp, "uScale"), this.canvas.height);
      const lp = gl.getAttribLocation(pp, "aPos");
      const lc = gl.getAttribLocation(pp, "aCol");
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs.gpos);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gp.subarray(0, this.alive * 3));
      gl.enableVertexAttribArray(lp);
      gl.vertexAttribPointer(lp, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufs.gcol);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gc.subarray(0, this.alive * 3));
      gl.enableVertexAttribArray(lc);
      gl.vertexAttribPointer(lc, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, this.alive);
      gl.disableVertexAttribArray(lp);
      gl.disableVertexAttribArray(lc);
    }
  }

  private frame = (now: number) => {
    if (!this.running) return;
    const dt = Math.min((now - this.last) / 1000, 1 / 30);
    this.last = now;
    this.step(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }
  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }
  /** Build a little pile and draw it, for reduced motion. */
  still() {
    for (let i = 0; i < 240; i++) this.step(1 / 60);
    this.draw();
  }
  destroy() {
    this.disposed = true;
    this.imageRequest++;
    this.stop();
    this.resources.destroy();
  }
}
