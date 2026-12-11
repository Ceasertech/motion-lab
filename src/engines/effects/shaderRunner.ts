/**
 * Runs a fragment-shader effect on a full-screen quad.
 *
 * Each effect only writes `vec3 effect(vec2 uv, vec2 p)`: uv is 0..1 across
 * the canvas, p is centred and aspect-corrected (-aspect..aspect, -1..1).
 * Every slider becomes a `u_<key>` float uniform (toggles are 0 or 1, choices
 * are their index), and a shared prelude supplies noise, fbm, rotation and a
 * palette function that follows the Colour control.
 */
import type { Control, Params, Pointer } from "./core";

const PRELUDE = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec4 uMouse; // x, y in 0..1 (y up), z = pointer down, w = pointer inside
#define PI 3.14159265
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
`;

// Palette follows the "palette" choice: rainbow, brand, fire, ice, mono.
const PALETTE = `
vec3 pal(float t) {
  float m = u_palette;
  if (m < 0.5) return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67)));
  if (m < 1.5) return mix(mix(vec3(0.78, 0.42, 0.3), vec3(0.85, 0.66, 0.3), smoothstep(0.0, 0.5, fract(t))), vec3(0.35, 0.7, 0.68), smoothstep(0.5, 1.0, fract(t)));
  if (m < 2.5) return vec3(1.0, 0.35, 0.05) * (0.6 + 0.4 * cos(6.28318 * t)) + vec3(0.2, 0.05, 0.0) + vec3(0.6, 0.5, 0.1) * pow(0.5 + 0.5 * cos(6.28318 * (t + 0.1)), 4.0);
  if (m < 3.5) return vec3(0.1, 0.45, 0.8) * (0.6 + 0.4 * cos(6.28318 * t)) + vec3(0.6, 0.9, 1.0) * pow(0.5 + 0.5 * cos(6.28318 * (t + 0.2)), 3.0);
  return vec3(0.55 + 0.45 * cos(6.28318 * t));
}
`;

const VERT = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const uniformValue = (c: Control, v: Params[string]): number => {
  if (c.type === "toggle") return v ? 1 : 0;
  if (c.type === "choice") return Math.max(0, c.options.indexOf(String(v)));
  return Number(v);
};

export class ShaderRunner {
  private gl: WebGLRenderingContext;
  private program: WebGLProgram;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private raf = 0;
  private running = false;
  private t0 = performance.now();
  private pausedAt = 0;
  private scale: number;

  constructor(
    private canvas: HTMLCanvasElement,
    frag: string,
    private controls: Control[],
    public params: Params,
    private pointer: Pointer,
    lite: boolean,
  ) {
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: false });
    if (!gl) throw new Error("no webgl");
    this.gl = gl;
    this.scale = lite ? 0.5 : Math.min(window.devicePixelRatio || 1, 1.25);

    const decls = controls.map((c) => `uniform float u_${c.key};`).join("\n");
    const needsPalette = controls.some((c) => c.key === "palette");
    const src = `${PRELUDE}\n${decls}\n${needsPalette ? PALETTE : ""}\n${frag}\n
void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  vec2 p = (gl_FragCoord.xy * 2.0 - uRes) / uRes.y;
  gl_FragColor = vec4(clamp(effect(uv, p), 0.0, 1.0), 1.0);
}`;
    const compile = (type: number, s: string) => {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, s);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || "compile");
      return sh;
    };
    const program = gl.createProgram()!;
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, src));
    gl.bindAttribLocation(program, 0, "a");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "link");
    this.program = program;
    gl.useProgram(program);
    for (const n of ["uRes", "uTime", "uMouse", ...controls.map((c) => `u_${c.key}`)]) this.loc[n] = gl.getUniformLocation(program, n);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.resize();
  }

  resize() {
    this.canvas.width = Math.max(1, Math.round(this.canvas.clientWidth * this.scale));
    this.canvas.height = Math.max(1, Math.round(this.canvas.clientHeight * this.scale));
  }

  private draw(time: number) {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const cw = this.canvas.clientWidth || 1;
    const ch = this.canvas.clientHeight || 1;
    gl.viewport(0, 0, w, h);
    gl.useProgram(this.program);
    gl.uniform2f(this.loc.uRes, w, h);
    gl.uniform1f(this.loc.uTime, time);
    const ptr = this.pointer;
    const mx = ptr.inside ? ptr.x / cw : 0.5;
    const my = ptr.inside ? 1 - ptr.y / ch : 0.5;
    gl.uniform4f(this.loc.uMouse, mx, my, ptr.down ? 1 : 0, ptr.inside ? 1 : 0);
    for (const c of this.controls) gl.uniform1f(this.loc[`u_${c.key}`], uniformValue(c, this.params[c.key]));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private frame = (now: number) => {
    if (!this.running) return;
    this.draw((now - this.t0) / 1000);
    this.raf = requestAnimationFrame(this.frame);
  };

  start() {
    if (this.running) return;
    this.running = true;
    // Resume where it stopped rather than jumping ahead.
    if (this.pausedAt) this.t0 = performance.now() - this.pausedAt * 1000;
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    if (this.running) this.pausedAt = (performance.now() - this.t0) / 1000;
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  still() {
    this.draw(this.pausedAt || 4);
  }

  destroy() {
    this.stop();
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
