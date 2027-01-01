/**
 * Particle scatter: a figure made of sand grains that the cursor blows apart.
 *
 * Every grain has a home position on the figure. Each frame it is pulled
 * home by a spring, slowed by drag, and, if the cursor has just swept past
 * it on screen, pushed along the cursor's path with a little swirl and lift,
 * like breath on dry sand. A pushed grain stays loose for a moment (a weaker
 * spring) so the hole lingers before it fills back in.
 *
 * The figure is a built-in sculpture, a sphere, a word, or a picture the
 * visitor uploads; a picture becomes a relief of grains in its own colours.
 * Plain WebGL1 point sprites; the physics runs on the CPU over flat arrays.
 */

import { GLResources } from "./glResources";

export type ScatterShape = "sculpture" | "sphere" | "name" | "picture";

export type ScatterParams = {
  shape: ScatterShape;
  density: number;
  size: number;
  blow: number;
  reach: number;
  reform: number;
  linger: number;
  tint: number;
  depth: number;
  sand: "sand" | "marble" | "gold" | "ember" | "ice";
  autoRotate: boolean;
};

export const DEFAULT_SCATTER: ScatterParams = {
  shape: "sculpture",
  density: 1,
  size: 1,
  blow: 0.8,
  reach: 60,
  reform: 1,
  linger: 1.2,
  tint: 0.15,
  depth: 1,
  sand: "sand",
  autoRotate: true,
};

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

const VS = `
attribute vec3 aPos; attribute vec3 aCol; attribute float aLoose;
uniform mat4 uVP; uniform float uSize; uniform float uScale;
varying vec3 vCol; varying float vLoose;
void main() {
  vCol = aCol; vLoose = aLoose;
  vec4 p = uVP * vec4(aPos, 1.0);
  gl_Position = p;
  gl_PointSize = max(1.0, uSize * uScale / p.w);
}`;
const FS = `
precision mediump float;
varying vec3 vCol; varying float vLoose;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r = dot(d, d);
  if (r > 0.25) discard;
  // A lit grain: brighter on its upper left, and loose grains catch more light.
  float shade = 0.75 + 0.35 * (0.5 - d.y) + 0.15 * (0.5 - d.x);
  gl_FragColor = vec4(vCol * shade * (1.0 + vLoose * 0.25), 1.0);
}`;

const SANDS: Record<ScatterParams["sand"], V3[]> = {
  sand: [[0.9, 0.78, 0.6], [0.82, 0.68, 0.5], [0.95, 0.86, 0.7], [0.72, 0.58, 0.42]],
  marble: [[0.92, 0.92, 0.9], [0.8, 0.8, 0.82], [0.98, 0.97, 0.95], [0.6, 0.62, 0.66]],
  gold: [[0.95, 0.76, 0.3], [0.85, 0.6, 0.2], [1, 0.88, 0.5], [0.7, 0.48, 0.15]],
  ember: [[1, 0.45, 0.15], [0.95, 0.3, 0.1], [1, 0.7, 0.3], [0.6, 0.15, 0.08]],
  ice: [[0.7, 0.88, 1], [0.55, 0.75, 0.95], [0.9, 0.97, 1], [0.4, 0.6, 0.85]],
};

export class Scatter3D {
  private gl: WebGLRenderingContext;
  private resources: GLResources;
  private prog: WebGLProgram;
  private buf: { pos: WebGLBuffer; col: WebGLBuffer; loose: WebGLBuffer };
  private loc: { pos: number; col: number; loose: number; vp: WebGLUniformLocation | null; size: WebGLUniformLocation | null; scale: WebGLUniformLocation | null };
  private max: number;
  private n = 0;
  private home = new Float32Array(0);
  private pos = new Float32Array(0);
  private vel = new Float32Array(0);
  private col = new Float32Array(0);
  private base = new Float32Array(0); // the shape's own colours, before tint
  private loose = new Float32Array(0);
  private raf = 0;
  private running = false;
  private disposed = false;
  private imageRequest = 0;
  private last = 0;
  private t = 0;
  private swayT = 0;
  private yaw = 0.35;
  private pitch = 0.12;
  private dist = 3.2;
  private ptr = { x: -1, y: -1, px: -1, py: -1, inside: false, down: false, dragged: false };
  private picture: ImageBitmap | null = null;
  private built = "";
  private vp = new Float32Array(16);
  params: ScatterParams;

  constructor(private canvas: HTMLCanvasElement, params: ScatterParams, lite: boolean) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
    if (!gl) throw new Error("no webgl");
    this.gl = gl;
    this.resources = new GLResources(gl);
    this.params = params;
    this.max = lite ? 40000 : 120000;
    try {
      const p = this.resources.program(VS, FS);
      this.prog = p;
      this.buf = { pos: this.resources.buffer(), col: this.resources.buffer(), loose: this.resources.buffer() };
      this.loc = {
        pos: gl.getAttribLocation(p, "aPos"),
        col: gl.getAttribLocation(p, "aCol"),
        loose: gl.getAttribLocation(p, "aLoose"),
        vp: gl.getUniformLocation(p, "uVP"),
        size: gl.getUniformLocation(p, "uSize"),
        scale: gl.getUniformLocation(p, "uScale"),
      };
      gl.enable(gl.DEPTH_TEST);
      this.resize();
      this.rebuild(true);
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

  // ── Shapes ────────────────────────────────────────────────────────────
  /** Fill `home` and `base` for the current shape. Returns the point count. */
  private sculpture(count: number) {
    // A twisting ribbon that curls back on itself, like a carved stone swirl.
    let i = 0;
    while (i < count) {
      const u = Math.random();
      const v = Math.random() * 2 - 1;
      const ang = u * Math.PI * 3.2;
      const cx = Math.sin(ang) * 0.42 * (1 - u * 0.35);
      const cz = Math.cos(ang) * 0.42 * (1 - u * 0.35);
      const cy = u * 1.7 - 0.85;
      const tw = ang * 0.8 + u * 2;
      const w = 0.28 * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.05)) + 0.05;
      const thick = (Math.random() - 0.5) * 0.06;
      const x = cx + Math.cos(tw) * v * w + Math.sin(ang) * thick;
      const y = cy + Math.sin(tw) * v * w * 0.5;
      const z = cz - Math.sin(tw) * v * w + Math.cos(ang) * thick;
      this.home.set([x, y, z], i * 3);
      this.base.set([-1, -1, -1], i * 3);
      i++;
    }
    return count;
  }

  private sphere(count: number) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const c = Math.random() * 2 - 1;
      const s = Math.sqrt(1 - c * c);
      // A slightly lumpy surface reads as sand rather than a perfect ball.
      const r = 0.7 * (1 + (Math.random() - 0.5) * 0.03 + Math.sin(a * 5 + c * 4) * 0.03);
      this.home.set([Math.cos(a) * s * r, c * r, Math.sin(a) * s * r], i * 3);
      this.base.set([-1, -1, -1], i * 3);
    }
    return count;
  }

  private fromPixels(data: Uint8ClampedArray, w: number, h: number, count: number, useColour: boolean, depthScale: number) {
    // Collect the visible pixels, then sample them so the figure has `count` grains.
    const cells: number[] = [];
    // Treat the corner colour as background so a plain backdrop drops away.
    const bg = [data[0], data[1], data[2]];
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const o = (y * w + x) * 4;
        if (data[o + 3] < 100) continue;
        if (useColour && Math.abs(data[o] - bg[0]) + Math.abs(data[o + 1] - bg[1]) + Math.abs(data[o + 2] - bg[2]) < 24) continue;
        cells.push(y * w + x);
      }
    if (!cells.length) return 0;
    const size = Math.max(w, h);
    for (let i = 0; i < count; i++) {
      const k = cells[Math.floor(Math.random() * cells.length)];
      const x = k % w;
      const y = Math.floor(k / w);
      const o = k * 4;
      const r = data[o] / 255;
      const g = data[o + 1] / 255;
      const b = data[o + 2] / 255;
      const lum = 0.3 * r + 0.59 * g + 0.11 * b;
      const jx = (Math.random() - 0.5) / size;
      const jy = (Math.random() - 0.5) / size;
      this.home.set(
        [((x - w / 2) / size) * 1.8 + jx * 1.8, (-(y - h / 2) / size) * 1.8 + jy * 1.8, (lum - 0.5) * 0.35 * depthScale + (Math.random() - 0.5) * 0.04],
        i * 3,
      );
      this.base.set(useColour ? [r, g, b] : [-1, -1, -1], i * 3);
    }
    return count;
  }

  private name(count: number) {
    const c = document.createElement("canvas");
    c.width = 640;
    c.height = 220;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.fillStyle = "#fff";
    x.font = '900 170px "Space Grotesk", system-ui, sans-serif';
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText("CEASER", 320, 118);
    return this.fromPixels(x.getImageData(0, 0, 640, 220).data, 640, 220, count, false, 0);
  }

  private pictureShape(count: number) {
    if (!this.picture) return 0;
    const maxSide = 360;
    const s = Math.min(1, maxSide / Math.max(this.picture.width, this.picture.height));
    const w = Math.max(1, Math.round(this.picture.width * s));
    const h = Math.max(1, Math.round(this.picture.height * s));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const x = c.getContext("2d", { willReadFrequently: true })!;
    x.drawImage(this.picture, 0, 0, w, h);
    return this.fromPixels(x.getImageData(0, 0, w, h).data, w, h, count, true, this.params.depth);
  }

  /** Build the current shape. `scatter` starts the grains far away so they fly in. */
  private rebuild(scatter: boolean) {
    const p = this.params;
    const count = Math.max(2000, Math.round(this.max * Math.min(1, p.density)));
    const shape = p.shape === "picture" && !this.picture ? "sculpture" : p.shape;
    this.home = new Float32Array(count * 3);
    this.base = new Float32Array(count * 3);
    let n = 0;
    if (shape === "sphere") n = this.sphere(count);
    else if (shape === "name") n = this.name(count);
    else if (shape === "picture") n = this.pictureShape(count);
    else n = this.sculpture(count);
    if (!n) n = this.sculpture(count);
    this.n = n;
    const prev = this.pos;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    const prevLoose = this.loose;
    this.loose = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (!scatter && i < prevLoose.length) this.loose[i] = prevLoose[i];
      if (scatter || i * 3 >= prev.length) {
        // Start out in a wide cloud so the figure assembles itself.
        const a = Math.random() * Math.PI * 2;
        const c = Math.random() * 2 - 1;
        const r = 2 + Math.random() * 2;
        this.pos.set([Math.cos(a) * Math.sqrt(1 - c * c) * r, c * r, Math.sin(a) * Math.sqrt(1 - c * c) * r], i * 3);
        this.loose[i] = 1;
      } else this.pos.set(prev.subarray(i * 3, i * 3 + 3), i * 3);
    }
    this.recolour();
    this.built = this.buildKey();
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.pos);
    gl.bufferData(gl.ARRAY_BUFFER, this.pos, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.loose);
    gl.bufferData(gl.ARRAY_BUFFER, this.loose, gl.DYNAMIC_DRAW);
  }

  /** Colour every grain: the picture's own colour mixed with sand, or pure sand. */
  private recolour() {
    const sand = SANDS[this.params.sand];
    const tint = this.params.tint;
    for (let i = 0; i < this.n; i++) {
      const s = sand[Math.floor(Math.random() * sand.length)];
      const j = (Math.random() - 0.5) * 0.06;
      const b0 = this.base[i * 3];
      if (b0 < 0) this.col.set([s[0] + j, s[1] + j, s[2] + j], i * 3);
      else
        this.col.set(
          [b0 * (1 - tint) + s[0] * tint + j, this.base[i * 3 + 1] * (1 - tint) + s[1] * tint + j, this.base[i * 3 + 2] * (1 - tint) + s[2] * tint + j],
          i * 3,
        );
    }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.col);
    gl.bufferData(gl.ARRAY_BUFFER, this.col, gl.STATIC_DRAW);
  }

  /** What the figure was built from: shape, grain count and picture depth. */
  private buildKey() {
    const p = this.params;
    const shape = p.shape === "picture" && !this.picture ? "sculpture" : p.shape;
    return `${shape}|${Math.max(2000, Math.round(this.max * Math.min(1, p.density)))}|${shape === "picture" ? p.depth : 0}`;
  }

  private lastColourKey = "";
  /** Called by the page after slider changes. */
  sync() {
    const p = this.params;
    const key = this.buildKey();
    if (key !== this.built) {
      // A new shape flies in from a cloud; density or depth changes reshape in place.
      const shapeChanged = key.split("|")[0] !== this.built.split("|")[0];
      this.rebuild(shapeChanged);
    }
    const ck = `${p.sand}:${p.tint}`;
    if (ck !== this.lastColourKey) {
      this.lastColourKey = ck;
      this.recolour();
    }
  }

  /** Make a visitor's picture the figure. It never leaves their browser. */
  async loadImage(file: Blob) {
    if (this.disposed) throw new Error("Effect has been destroyed");
    const request = ++this.imageRequest;
    const bmp = await createImageBitmap(file);
    if (this.disposed || request !== this.imageRequest) {
      bmp.close();
      throw new Error("Image loading was superseded");
    }
    this.picture?.close();
    this.picture = bmp;
    this.params.shape = "picture";
    this.yaw = 0;
    this.swayT = 0;
    this.pitch = 0.05;
    this.rebuild(true);
  }

  // ── Input ─────────────────────────────────────────────────────────────
  pointerMove(x: number, y: number) {
    const p = this.ptr;
    if (p.down) {
      // Dragging turns the figure instead of blowing it.
      this.yaw -= (x - p.x) * 0.008;
      this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + (y - p.y) * 0.006));
      p.dragged = true;
    }
    p.x = x;
    p.y = y;
    p.inside = true;
  }
  pointerDown(x: number, y: number) {
    Object.assign(this.ptr, { x, y, px: x, py: y, down: true, dragged: false, inside: true });
  }
  pointerUp() {
    this.ptr.down = false;
  }
  pointerLeave() {
    Object.assign(this.ptr, { inside: false, down: false });
  }
  wheel(dy: number) {
    this.dist = Math.max(1.4, Math.min(7, this.dist * (1 + dy * 0.001)));
  }

  // ── Simulation ────────────────────────────────────────────────────────
  private eye(): V3 {
    const cp = Math.cos(this.pitch);
    return [Math.sin(this.yaw) * cp * this.dist, Math.sin(this.pitch) * this.dist, Math.cos(this.yaw) * cp * this.dist];
  }

  private step(dt: number) {
    const p = this.params;
    this.t += dt;
    if (p.autoRotate && !this.ptr.down) {
      // A picture only reads from the front, so it sways instead of spinning round.
      if (p.shape === "picture" && this.picture) {
        this.swayT += dt;
        // Take the short way back to the front after a full spin.
        this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
        this.yaw +=(Math.sin(this.swayT * 0.4) * 0.45 - this.yaw) * Math.min(1, dt * 2);
      } else this.yaw += dt * 0.15;
    }

    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const eye = this.eye();
    this.vp = mul(perspective(Math.PI / 4, w / h, 0.05, 50), lookAt(eye, [0, 0, 0], [0, 1, 0]));
    const m = this.vp;

    // The cursor's sweep this frame, in screen pixels and in world space.
    const ptr = this.ptr;
    const sx = ptr.x - ptr.px;
    const sy = ptr.y - ptr.py;
    const sweep = Math.hypot(sx, sy);
    const blowing = ptr.inside && !ptr.down && sweep > 0.5;
    const f = norm(sub([0, 0, 0], eye));
    const right = norm(cross(f, [0, 1, 0]));
    const up = cross(right, f);
    const worldPerPx = (2 * this.dist * Math.tan(Math.PI / 8)) / h;
    const wx = (right[0] * sx - up[0] * sy) * worldPerPx;
    const wy = (right[1] * sx - up[1] * sy) * worldPerPx;
    const wz = (right[2] * sx - up[2] * sy) * worldPerPx;
    const R = p.reach;
    const k = Math.min(dt * 60, 2);
    const spring = 0.035 * p.reform;
    const decay = dt / Math.max(0.1, p.linger);

    for (let i = 0; i < this.n; i++) {
      const o = i * 3;
      let x = this.pos[o];
      let y = this.pos[o + 1];
      let z = this.pos[o + 2];

      if (blowing) {
        // Project to the screen and test against the cursor's swept segment.
        const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
        const px = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / cw * 0.5 + 0.5) * w;
        const py = (1 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / cw * 0.5 + 0.5)) * h;
        // Distance from the grain to the segment the cursor travelled.
        const ax = px - ptr.px;
        const ay = py - ptr.py;
        const tt = Math.max(0, Math.min(1, (ax * sx + ay * sy) / (sweep * sweep)));
        const dx = ax - sx * tt;
        const dy = ay - sy * tt;
        const d = Math.hypot(dx, dy);
        if (d < R) {
          const s = (1 - d / R) * p.blow * Math.min(2, 0.4 + sweep / 16);
          // Carried along the sweep, but each grain also gets its own kick in
          // every direction, so it bursts into a cloud instead of a ribbon.
          const spread = 0.035 + sweep * 0.0012;
          this.vel[o] += (wx * 1.2 + (Math.random() - 0.5) * spread) * s;
          this.vel[o + 1] += (wy * 1.2 + (Math.random() - 0.35) * spread) * s;
          this.vel[o + 2] += (wz * 1.2 + (Math.random() - 0.5) * spread * 1.4) * s;
          this.loose[i] = 1;
        }
      }

      const l = this.loose[i];
      const pull = spring * (1 - l * 0.85);
      this.vel[o] = (this.vel[o] + (this.home[o] - x) * pull * k) * 0.92;
      this.vel[o + 1] = (this.vel[o + 1] + (this.home[o + 1] - y) * pull * k) * 0.92;
      this.vel[o + 2] = (this.vel[o + 2] + (this.home[o + 2] - z) * pull * k) * 0.92;
      // Loose grains drift a little, the way blown sand hangs in the air.
      if (l > 0) {
        this.vel[o + 1] -= 0.0006 * k * l;
        this.loose[i] = Math.max(0, l - decay);
      }
      x += this.vel[o] * k;
      y += this.vel[o + 1] * k;
      z += this.vel[o + 2] * k;
      this.pos[o] = x;
      this.pos[o + 1] = y;
      this.pos[o + 2] = z;
    }
    ptr.px = ptr.x;
    ptr.py = ptr.y;
  }

  private draw() {
    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0.035, 0.033, 0.04, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.loc.vp, false, this.vp);
    gl.uniform1f(this.loc.size, 0.0065 * this.params.size * (this.n < 50000 ? 1.4 : 1));
    gl.uniform1f(this.loc.scale, this.canvas.height);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.pos);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pos);
    gl.enableVertexAttribArray(this.loc.pos);
    gl.vertexAttribPointer(this.loc.pos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.col);
    gl.enableVertexAttribArray(this.loc.col);
    gl.vertexAttribPointer(this.loc.col, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf.loose);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.loose);
    gl.enableVertexAttribArray(this.loc.loose);
    gl.vertexAttribPointer(this.loc.loose, 1, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.POINTS, 0, this.n);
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
  /** Let it assemble, then draw one frame, for reduced motion. */
  still() {
    for (let i = 0; i < 180; i++) this.step(1 / 60);
    this.draw();
  }
  /** -1: no picture. 1: picture shown. */
  buildProgress() {
    return this.params.shape === "picture" && this.picture ? 1 : -1;
  }
  destroy() {
    this.disposed = true;
    this.imageRequest++;
    this.stop();
    this.picture?.close();
    this.resources.destroy();
    this.picture = null;
  }
}
