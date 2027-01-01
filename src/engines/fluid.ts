/**
 * A small GPU fluid simulation (Stam's "stable fluids") in WebGL.
 *
 * Every frame: measure curl, push it back as vorticity confinement, compute
 * divergence, solve for pressure with Jacobi iterations, subtract its
 * gradient so the flow stays incompressible, then carry velocity and dye
 * along the flow (semi-Lagrangian advection). Dye is what you see.
 *
 * Works on WebGL2, or WebGL1 with half-float textures. Bilinear sampling is
 * done in the shader, so it does not depend on float-texture filtering.
 */

import { GLResources, type GL } from "./glResources";

export type FluidColorMode = "rainbow" | "brand" | "ink" | "mono";

export type FluidParams = {
  /** How long the dye lingers: 0 vanishes at once, 1 never fades. */
  dyeFade: number;
  /** How long motion lingers. */
  velocityFade: number;
  /** Vorticity confinement: higher keeps swirls tight and lively. */
  curl: number;
  /** Size of each splat, as a fraction of the canvas. */
  splatRadius: number;
  /** How hard the pointer pushes. */
  force: number;
  pressureIterations: number;
  colorMode: FluidColorMode;
  /** Light shading on the dye, as if it had depth. */
  shading: boolean;
  /** Occasional splats on their own while nobody is touching it. */
  autoSplats: boolean;
  /** Seconds of stillness before an idle splat. */
  splatInterval?: number;
  /** Custom dye colours (0..1 RGB), used instead of colorMode when set. */
  palette?: [number, number, number][];
  /** How bright each splat's dye is. */
  dyeStrength?: number;
};

export type FluidQuality = { simResolution: number; dyeResolution: number };

export const DEFAULT_FLUID: FluidParams = {
  dyeFade: 0.985,
  velocityFade: 0.995,
  curl: 28,
  splatRadius: 0.22,
  force: 6000,
  pressureIterations: 20,
  colorMode: "rainbow",
  shading: true,
  autoSplats: true,
};

const VERT = `
precision highp float;
attribute vec2 aPosition;
uniform vec2 texelSize;
varying vec2 vUv, vL, vR, vT, vB;
void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(texelSize.x, 0.0);
  vR = vUv + vec2(texelSize.x, 0.0);
  vT = vUv + vec2(0.0, texelSize.y);
  vB = vUv - vec2(0.0, texelSize.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const HEAD = `precision highp float; precision highp sampler2D;
varying vec2 vUv, vL, vR, vT, vB;`;

// Manual bilinear filter: half-float textures are not filterable everywhere.
const BILERP = `
vec4 bilerp (sampler2D tex, vec2 uv, vec2 size) {
  vec2 st = uv / size - 0.5;
  vec2 i = floor(st);
  vec2 f = fract(st);
  vec4 a = texture2D(tex, (i + vec2(0.5, 0.5)) * size);
  vec4 b = texture2D(tex, (i + vec2(1.5, 0.5)) * size);
  vec4 c = texture2D(tex, (i + vec2(0.5, 1.5)) * size);
  vec4 d = texture2D(tex, (i + vec2(1.5, 1.5)) * size);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`;

const FRAG = {
  copy: `${HEAD} uniform sampler2D uTexture; uniform float value;
    void main () { gl_FragColor = value * texture2D(uTexture, vUv); }`,

  splat: `${HEAD} uniform sampler2D uTarget; uniform float aspectRatio; uniform vec3 color; uniform vec2 point; uniform float radius;
    void main () {
      vec2 p = vUv - point.xy; p.x *= aspectRatio;
      vec3 splat = exp(-dot(p, p) / radius) * color;
      gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + splat, 1.0);
    }`,

  advect: `${HEAD} ${BILERP}
    uniform sampler2D uVelocity; uniform sampler2D uSource;
    uniform vec2 texelSize; uniform vec2 dyeTexelSize; uniform float dt; uniform float dissipation;
    void main () {
      vec2 coord = vUv - dt * bilerp(uVelocity, vUv, texelSize).xy * texelSize;
      gl_FragColor = dissipation * bilerp(uSource, coord, dyeTexelSize);
      gl_FragColor.a = 1.0;
    }`,

  divergence: `${HEAD} uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uVelocity, vL).x;
      float R = texture2D(uVelocity, vR).x;
      float T = texture2D(uVelocity, vT).y;
      float B = texture2D(uVelocity, vB).y;
      vec2 C = texture2D(uVelocity, vUv).xy;
      if (vL.x < 0.0) { L = -C.x; }
      if (vR.x > 1.0) { R = -C.x; }
      if (vT.y > 1.0) { T = -C.y; }
      if (vB.y < 0.0) { B = -C.y; }
      gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
    }`,

  curl: `${HEAD} uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uVelocity, vL).y;
      float R = texture2D(uVelocity, vR).y;
      float T = texture2D(uVelocity, vT).x;
      float B = texture2D(uVelocity, vB).x;
      gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
    }`,

  vorticity: `${HEAD} uniform sampler2D uVelocity; uniform sampler2D uCurl; uniform float curl; uniform float dt;
    void main () {
      float L = texture2D(uCurl, vL).x;
      float R = texture2D(uCurl, vR).x;
      float T = texture2D(uCurl, vT).x;
      float B = texture2D(uCurl, vB).x;
      float C = texture2D(uCurl, vUv).x;
      vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
      force /= length(force) + 0.0001;
      force *= curl * C;
      force.y *= -1.0;
      vec2 v = texture2D(uVelocity, vUv).xy + force * dt;
      v = clamp(v, -1000.0, 1000.0);
      gl_FragColor = vec4(v, 0.0, 1.0);
    }`,

  pressure: `${HEAD} uniform sampler2D uPressure; uniform sampler2D uDivergence;
    void main () {
      float L = texture2D(uPressure, vL).x;
      float R = texture2D(uPressure, vR).x;
      float T = texture2D(uPressure, vT).x;
      float B = texture2D(uPressure, vB).x;
      float divergence = texture2D(uDivergence, vUv).x;
      gl_FragColor = vec4((L + R + B + T - divergence) * 0.25, 0.0, 0.0, 1.0);
    }`,

  gradient: `${HEAD} uniform sampler2D uPressure; uniform sampler2D uVelocity;
    void main () {
      float L = texture2D(uPressure, vL).x;
      float R = texture2D(uPressure, vR).x;
      float T = texture2D(uPressure, vT).x;
      float B = texture2D(uPressure, vB).x;
      vec2 v = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B);
      gl_FragColor = vec4(v, 0.0, 1.0);
    }`,

  display: `${HEAD} uniform sampler2D uTexture; uniform vec2 texelSize; uniform float shading; uniform vec3 background; uniform float invert; uniform float transparent;
    void main () {
      vec3 c = texture2D(uTexture, vUv).rgb;
      if (shading > 0.5) {
        vec3 lc = texture2D(uTexture, vL).rgb;
        vec3 rc = texture2D(uTexture, vR).rgb;
        vec3 tc = texture2D(uTexture, vT).rgb;
        vec3 bc = texture2D(uTexture, vB).rgb;
        float dx = length(rc) - length(lc);
        float dy = length(tc) - length(bc);
        vec3 n = normalize(vec3(dx, dy, length(texelSize)));
        float diffuse = clamp(dot(n, vec3(0.0, 0.0, 1.0)) + 0.7, 0.7, 1.0);
        c *= diffuse;
      }
      // Transparent: the dye alone, premultiplied, so the page shows through
      // wherever there is no colour. Used for room backgrounds.
      if (transparent > 0.5) {
        vec3 d = clamp(c, 0.0, 1.0);
        float a = max(d.r, max(d.g, d.b));
        gl_FragColor = vec4(d, a);
        return;
      }
      // "ink" draws dark pigment on a light page instead of light on dark.
      vec3 outc = invert > 0.5 ? background * (1.0 - clamp(c, 0.0, 1.0)) : background + c;
      gl_FragColor = vec4(outc, 1.0);
    }`,
};

type FBO = {
  texture: WebGLTexture;
  fbo: WebGLFramebuffer;
  width: number;
  height: number;
  texel: [number, number];
  attach: (unit: number) => number;
};

type DoubleFBO = { read: FBO; write: FBO; swap: () => void; width: number; height: number; texel: [number, number] };

type Program = { program: WebGLProgram; uniforms: Record<string, WebGLUniformLocation | null> };

const hsv = (h: number, s: number, v: number): [number, number, number] => {
  const i = Math.floor(h * 6);
  const f = h * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  return ([
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ][i % 6] as [number, number, number]);
};

// House accents: terracotta, brass, sea glass, violet, signal green.
const BRAND: [number, number, number][] = [
  [0.78, 0.42, 0.3],
  [0.85, 0.66, 0.3],
  [0.35, 0.7, 0.68],
  [0.55, 0.42, 0.85],
  [0.35, 0.75, 0.45],
];

export class FluidSim {
  private gl: GL;
  private resources: GLResources;
  private targets: FBO[] = [];
  private targetSize = "";
  private canvas: HTMLCanvasElement;
  private progs!: Record<keyof typeof FRAG, Program>;
  private velocity!: DoubleFBO;
  private dye!: DoubleFBO;
  private pressure!: DoubleFBO;
  private divergence!: FBO;
  private curlFbo!: FBO;
  private format!: { internal: number; format: number; type: number };
  private raf = 0;
  private last = 0;
  private hue = Math.random();
  private idle = 0;
  private running = false;
  private transparent: boolean;
  params: FluidParams;
  quality: FluidQuality;

  private constructor(canvas: HTMLCanvasElement, gl: GL, params: FluidParams, quality: FluidQuality, transparent: boolean) {
    this.canvas = canvas;
    this.gl = gl;
    this.resources = new GLResources(gl);
    this.params = params;
    this.quality = quality;
    this.transparent = transparent;
  }

  /**
   * Returns null when the device cannot run it, so the caller can fall back.
   * `transparent` draws only the dye, letting the page behind show through.
   */
  static create(canvas: HTMLCanvasElement, params: FluidParams, quality: FluidQuality, transparent = false): FluidSim | null {
    const opts: WebGLContextAttributes = { alpha: transparent, premultipliedAlpha: true, depth: false, stencil: false, antialias: false, preserveDrawingBuffer: false };
    const gl2 = canvas.getContext("webgl2", opts) as WebGL2RenderingContext | null;
    const gl = gl2 ?? (canvas.getContext("webgl", opts) as WebGLRenderingContext | null);
    if (!gl) return null;
    const sim = new FluidSim(canvas, gl, params, quality, transparent);
    try {
      if (!sim.pickFormat()) { sim.destroy(); return null; }
      sim.compile();
      sim.buildTargets();
    } catch {
      sim.destroy();
      return null;
    }
    return sim;
  }

  private pickFormat(): boolean {
    const gl = this.gl;
    if (typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext) {
      if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return false;
      this.format = { internal: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT };
    } else {
      const half = gl.getExtension("OES_texture_half_float");
      if (!half) return false;
      this.format = { internal: gl.RGBA, format: gl.RGBA, type: half.HALF_FLOAT_OES };
    }
    // Probe: some phones advertise half floats but cannot render to them.
    const probe = this.makeFBO(4, 4);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    this.resources.deleteTarget(probe.texture, probe.fbo);
    this.targets = [];
    return ok;
  }

  private compile() {
    const gl = this.gl;
    const progs = {} as Record<keyof typeof FRAG, Program>;
    for (const [name, src] of Object.entries(FRAG) as [keyof typeof FRAG, string][]) {
      const program = this.resources.program(VERT, src, "aPosition");
      const uniforms: Program["uniforms"] = {};
      const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
      for (let i = 0; i < n; i++) {
        const u = gl.getActiveUniform(program, i)!;
        uniforms[u.name] = gl.getUniformLocation(program, u.name);
      }
      progs[name] = { program, uniforms };
    }
    this.progs = progs;

    // One full-screen quad, drawn as two triangles.
    gl.bindBuffer(gl.ARRAY_BUFFER, this.resources.buffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.resources.buffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enableVertexAttribArray(0);
  }

  private makeFBO(w: number, h: number): FBO {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    const texture = this.resources.texture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, this.format.internal, w, h, 0, this.format.format, this.format.type, null);
    const fbo = this.resources.framebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const target: FBO = {
      texture,
      fbo,
      width: w,
      height: h,
      texel: [1 / w, 1 / h],
      attach: (unit: number) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        return unit;
      },
    };
    this.targets.push(target);
    return target;
  }

  private makeDouble(w: number, h: number): DoubleFBO {
    let read = this.makeFBO(w, h);
    let write = this.makeFBO(w, h);
    return {
      width: w,
      height: h,
      texel: [1 / w, 1 / h],
      get read() { return read; },
      get write() { return write; },
      swap() { [read, write] = [write, read]; },
    } as DoubleFBO;
  }

  private size(res: number) {
    // Hidden, collapsed and very wide containers must not allocate enormous
    // textures. Preserve aspect as closely as possible within GPU limits.
    const aspect = Math.max(1, this.canvas.width) / Math.max(1, this.canvas.height);
    const limit = Math.min(4096, Number(this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE)) || 4096);
    const min = Math.max(1, Math.round(Math.min(res, limit / Math.max(aspect, 1 / aspect))));
    const max = Math.max(1, Math.min(limit, Math.round(min * Math.max(aspect, 1 / aspect))));
    return aspect >= 1 ? { w: max, h: min } : { w: min, h: max };
  }

  private buildTargets() {
    const sim = this.size(this.quality.simResolution);
    const dye = this.size(this.quality.dyeResolution);
    const targetSize = `${sim.w}:${sim.h}:${dye.w}:${dye.h}`;
    if (targetSize === this.targetSize) return;
    for (const target of this.targets) this.resources.deleteTarget(target.texture, target.fbo);
    this.targets = [];
    this.targetSize = targetSize;
    this.velocity = this.makeDouble(sim.w, sim.h);
    this.pressure = this.makeDouble(sim.w, sim.h);
    this.divergence = this.makeFBO(sim.w, sim.h);
    this.curlFbo = this.makeFBO(sim.w, sim.h);
    this.dye = this.makeDouble(dye.w, dye.h);
  }

  /** Call after the canvas changes size. Starts the fluid fresh. */
  resize() {
    this.buildTargets();
  }

  private blit(target: FBO | null) {
    const gl = this.gl;
    if (target) {
      gl.viewport(0, 0, target.width, target.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
    } else {
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  }

  private use(name: keyof typeof FRAG) {
    const p = this.progs[name];
    this.gl.useProgram(p.program);
    return p.uniforms;
  }

  private nextColor(): [number, number, number] {
    const mode = this.params.colorMode;
    this.hue = (this.hue + 0.07 + Math.random() * 0.05) % 1;
    let c: [number, number, number];
    const custom = this.params.palette;
    if (custom?.length) c = custom[Math.floor(Math.random() * custom.length)];
    else if (mode === "brand") c = BRAND[Math.floor(Math.random() * BRAND.length)];
    else if (mode === "mono") c = [0.75, 0.75, 0.78];
    else if (mode === "ink") c = hsv(0.6 + Math.random() * 0.1, 0.6, 0.9);
    else c = hsv(this.hue, 1, 1);
    const k = this.params.dyeStrength ?? 0.15;
    return [c[0] * k, c[1] * k, c[2] * k];
  }

  /** Push the fluid at (x, y) in 0..1 canvas space, with a velocity in pixels. */
  splat(x: number, y: number, dx: number, dy: number, color = this.nextColor()) {
    const gl = this.gl;
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const radius = (this.params.splatRadius / 100) * (aspect > 1 ? aspect : 1);
    let u = this.use("splat");
    gl.uniform1i(u.uTarget, this.velocity.read.attach(0));
    gl.uniform1f(u.aspectRatio, aspect);
    gl.uniform2f(u.point, x, y);
    gl.uniform3f(u.color, dx, dy, 0);
    gl.uniform1f(u.radius, radius);
    this.blit(this.velocity.write);
    this.velocity.swap();

    u = this.use("splat");
    gl.uniform1i(u.uTarget, this.dye.read.attach(0));
    gl.uniform3f(u.color, color[0], color[1], color[2]);
    this.blit(this.dye.write);
    this.dye.swap();
    this.idle = 0;
  }

  randomSplats(n: number) {
    for (let i = 0; i < n; i++) {
      const c = this.nextColor();
      this.splat(Math.random(), Math.random(), 1000 * (Math.random() - 0.5), 1000 * (Math.random() - 0.5), [c[0] * 10, c[1] * 10, c[2] * 10]);
    }
  }

  /** Pointer movement in canvas pixels: from (px, py) to (x, y). */
  pointerMove(x: number, y: number, px: number, py: number) {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    const dx = ((x - px) / w) * this.params.force;
    const dy = (-(y - py) / h) * this.params.force;
    if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
    this.splat(x / w, 1 - y / h, dx, dy);
  }

  private step(dt: number) {
    const gl = this.gl;
    const p = this.params;
    const vt = this.velocity.texel;

    let u = this.use("curl");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform1i(u.uVelocity, this.velocity.read.attach(0));
    this.blit(this.curlFbo);

    u = this.use("vorticity");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform1i(u.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(u.uCurl, this.curlFbo.attach(1));
    gl.uniform1f(u.curl, p.curl);
    gl.uniform1f(u.dt, dt);
    this.blit(this.velocity.write);
    this.velocity.swap();

    u = this.use("divergence");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform1i(u.uVelocity, this.velocity.read.attach(0));
    this.blit(this.divergence);

    u = this.use("copy");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform1i(u.uTexture, this.pressure.read.attach(0));
    gl.uniform1f(u.value, 0.8);
    this.blit(this.pressure.write);
    this.pressure.swap();

    u = this.use("pressure");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform1i(u.uDivergence, this.divergence.attach(0));
    for (let i = 0; i < p.pressureIterations; i++) {
      gl.uniform1i(u.uPressure, this.pressure.read.attach(1));
      this.blit(this.pressure.write);
      this.pressure.swap();
    }

    u = this.use("gradient");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform1i(u.uPressure, this.pressure.read.attach(0));
    gl.uniform1i(u.uVelocity, this.velocity.read.attach(1));
    this.blit(this.velocity.write);
    this.velocity.swap();

    u = this.use("advect");
    gl.uniform2f(u.texelSize, vt[0], vt[1]);
    gl.uniform2f(u.dyeTexelSize, vt[0], vt[1]);
    gl.uniform1i(u.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(u.uSource, this.velocity.read.attach(0));
    gl.uniform1f(u.dt, dt);
    gl.uniform1f(u.dissipation, p.velocityFade);
    this.blit(this.velocity.write);
    this.velocity.swap();

    gl.uniform2f(u.dyeTexelSize, this.dye.texel[0], this.dye.texel[1]);
    gl.uniform1i(u.uVelocity, this.velocity.read.attach(0));
    gl.uniform1i(u.uSource, this.dye.read.attach(1));
    gl.uniform1f(u.dissipation, p.dyeFade);
    this.blit(this.dye.write);
    this.dye.swap();
  }

  private render() {
    const gl = this.gl;
    const u = this.use("display");
    const ink = this.params.colorMode === "ink";
    gl.uniform2f(u.texelSize, 1 / gl.drawingBufferWidth, 1 / gl.drawingBufferHeight);
    gl.uniform1i(u.uTexture, this.dye.read.attach(0));
    gl.uniform1f(u.shading, this.params.shading ? 1 : 0);
    gl.uniform1f(u.invert, ink ? 1 : 0);
    gl.uniform1f(u.transparent, this.transparent ? 1 : 0);
    if (ink) gl.uniform3f(u.background, 0.96, 0.94, 0.9);
    else gl.uniform3f(u.background, 0.03, 0.03, 0.05);
    this.blit(null);
  }

  private frame = (now: number) => {
    if (!this.running) return;
    const dt = Math.min((now - this.last) / 1000, 1 / 30);
    this.last = now;
    this.idle += dt;
    if (this.params.autoSplats && this.idle > (this.params.splatInterval ?? 2.5)) this.randomSplats(1 + Math.floor(Math.random() * 2));
    this.step(dt);
    this.render();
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

  /** Draw a single frame, used when motion is reduced and the sim is paused. */
  still() {
    this.step(1 / 60);
    this.render();
  }

  destroy() {
    this.stop();
    this.resources.destroy();
    this.targets = [];
    this.targetSize = "";
  }
}
