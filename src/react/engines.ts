/**
 * Engine adapters: one per kind of effect, all exposing the same small
 * interface (start, stop, still, destroy, setParams, pointer input), so the
 * <Effect> component and the demo gallery can host any effect the same way.
 */
import { observeResize } from "./visibility";
import { FluidSim, type FluidParams } from "../engines/fluid";
import { ParticleField, DEFAULT_PARTICLES, type ParticleParams } from "../engines/particles";
import { ShaderRunner } from "../engines/effects/shaderRunner";
import { DEFAULT_SAND, Sand3D } from "../engines/sand3d";
import { DEFAULT_SCATTER, Scatter3D } from "../engines/scatter3d";
import type { Api, EffectDef, Instance, Params, Pointer } from "../engines/effects/core";

export const isLite = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4);

export const prefersReduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export type Engine = {
  start: () => void;
  stop: () => void;
  still: () => void;
  destroy: () => void;
  setParams: (p: Params) => void;
  down: (x: number, y: number) => void;
  move: (x: number, y: number) => void;
  up: () => void;
  leave: () => void;
  wheel?: (dy: number) => void;
  loadImage?: (file: Blob) => Promise<void>;
  progress?: () => number;
};

export const defaults = (def: EffectDef): Params => Object.fromEntries(def.controls.map((c) => [c.key, c.value]));

// ── Engines: one adapter per kind of effect ─────────────────────────────

export const make2d = (canvas: HTMLCanvasElement, def: Extract<EffectDef, { kind: "2d" }>, params: Params, pointer: Pointer, lite: boolean): Engine => {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is unavailable");
  const api: Api = { ctx, w: 1, h: 1, pointer, params, lite, time: 0 };
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 2);
    api.w = canvas.clientWidth || 1;
    api.h = canvas.clientHeight || 1;
    canvas.width = Math.round(api.w * dpr);
    canvas.height = Math.round(api.h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  ctx.fillStyle = "#06060a";
  ctx.fillRect(0, 0, api.w, api.h);
  const inst: Instance = def.create(api);
  let raf = 0;
  let running = false;
  let last = 0;
  const tick = (dt: number) => {
    api.time += dt;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    inst.frame(dt);
    pointer.px = pointer.x;
    pointer.py = pointer.y;
  };
  const loop = (now: number) => {
    if (!running) return;
    tick(Math.min((now - last) / 1000, 1 / 30));
    last = now;
    raf = requestAnimationFrame(loop);
  };
  const disconnectResize = observeResize(canvas, () => {
    fit();
    inst.resize?.();
    if (!running) tick(0);
  });
  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(loop);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    still() {
      for (let i = 0; i < 45; i++) tick(1 / 60);
    },
    destroy() {
      running = false;
      cancelAnimationFrame(raf);
      disconnectResize();
    },
    setParams(p) {
      Object.assign(params, p);
    },
    down: (x, y) => inst.down?.(x, y),
    move: () => {},
    up: () => inst.up?.(),
    leave: () => {},
  };
};

export const makeShader = (canvas: HTMLCanvasElement, def: Extract<EffectDef, { kind: "shader" }>, params: Params, pointer: Pointer, lite: boolean): Engine => {
  const r = new ShaderRunner(canvas, def.frag, def.controls, params, pointer, lite);
  const disconnectResize = observeResize(canvas, () => r.resize());
  return {
    start: () => r.start(),
    stop: () => r.stop(),
    still: () => r.still(),
    destroy: () => {
      disconnectResize();
      r.destroy();
    },
    setParams: (p) => Object.assign(params, p),
    down: () => {},
    move: () => {},
    up: () => {},
    leave: () => {},
  };
};

export const makeParticles = (canvas: HTMLCanvasElement, def: Extract<EffectDef, { kind: "particles" }>, lite: boolean): Engine => {
  const p: ParticleParams = { ...DEFAULT_PARTICLES, ...(def.particles as Partial<ParticleParams>) };
  if (lite) p.count = Math.round(p.count * 0.45);
  const f = new ParticleField(canvas, p);
  const disconnectResize = observeResize(canvas, () => f.resize());
  return {
    start: () => f.start(),
    stop: () => f.stop(),
    still: () => f.still(),
    destroy: () => {
      disconnectResize();
      f.destroy();
    },
    setParams(next) {
      const before = f.params.count;
      Object.assign(f.params, next);
      if (lite && typeof next.count === "number") f.params.count = Math.round(next.count * 0.45);
      if (f.params.count !== before) f.reseed();
    },
    down: (x, y) => f.pointerDown(x, y),
    move: (x, y) => f.pointerMove(x, y),
    up: () => f.pointerUp(),
    leave: () => f.pointerLeave(),
  };
};

export const makeFluid = (canvas: HTMLCanvasElement, overlay: HTMLCanvasElement | null, def: Extract<EffectDef, { kind: "fluid" }>, lite: boolean): Engine | null => {
  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.5);
    const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  };
  fit();
  const base = { pressureIterations: lite ? 10 : 20, ...(def.fluid as Partial<FluidParams>) } as FluidParams;
  const sim = FluidSim.create(canvas, base, lite ? { simResolution: 64, dyeResolution: 384 } : { simResolution: 128, dyeResolution: 1024 });
  if (!sim) return null;
  sim.randomSplats(6);
  const sparks = def.sparks && overlay ? new ParticleField(overlay, { ...DEFAULT_PARTICLES, mode: "sparks", colorMode: "brand", trails: 0, glow: true, size: 1.4 }) : null;
  const disconnectResize = observeResize(canvas, () => {
    fit();
    sim.resize();
    sim.randomSplats(4);
    sparks?.resize();
  });
  let prev: { x: number; y: number } | null = null;
  return {
    start() {
      sim.start();
      sparks?.start();
    },
    stop() {
      sim.stop();
      sparks?.stop();
    },
    still() {
      sim.still();
    },
    destroy() {
      disconnectResize();
      sim.destroy();
      sparks?.destroy();
    },
    setParams(p) {
      Object.assign(sim.params, p);
      if (lite) sim.params.pressureIterations = 10;
      if (sparks && typeof p.colorMode === "string") sparks.params.colorMode = p.colorMode === "brand" ? "brand" : p.colorMode === "rainbow" ? "rainbow" : "mono";
    },
    down(x, y) {
      const w = canvas.clientWidth || 1;
      const h = canvas.clientHeight || 1;
      if (sparks) {
        sparks.pointerDown(x, y);
        sim.splat(x / w, 1 - y / h, 0, -800);
      } else sim.splat(x / w, 1 - y / h, 0, 0);
      prev = { x, y };
    },
    move(x, y) {
      if (prev) sim.pointerMove(x, y, prev.x, prev.y);
      prev = { x, y };
      sparks?.pointerMove(x, y);
    },
    up: () => sparks?.pointerUp(),
    leave() {
      prev = null;
      sparks?.pointerLeave();
    },
  };
};

export const makeSand = (canvas: HTMLCanvasElement, lite: boolean): Engine => {
  const s = new Sand3D(canvas, { ...DEFAULT_SAND }, lite);
  const disconnectResize = observeResize(canvas, () => s.resize());
  return {
    start: () => s.start(),
    stop: () => s.stop(),
    still: () => s.still(),
    destroy: () => {
      disconnectResize();
      s.destroy();
    },
    setParams: (p) => Object.assign(s.params, p),
    down: (x, y) => s.pointerDown(x, y),
    move: (x, y) => s.pointerMove(x, y),
    up: () => s.pointerUp(),
    leave: () => s.pointerUp(),
    wheel: (dy) => s.wheel(dy),
    loadImage: (file) => s.loadImage(file),
    progress: () => s.buildProgress(),
  };
};

export const makeScatter = (canvas: HTMLCanvasElement, lite: boolean): Engine => {
  const s = new Scatter3D(canvas, { ...DEFAULT_SCATTER }, lite);
  const disconnectResize = observeResize(canvas, () => s.resize());
  return {
    start: () => s.start(),
    stop: () => s.stop(),
    still: () => s.still(),
    destroy: () => {
      disconnectResize();
      s.destroy();
    },
    setParams: (p) => {
      Object.assign(s.params, p);
      s.sync();
    },
    down: (x, y) => s.pointerDown(x, y),
    move: (x, y) => s.pointerMove(x, y),
    up: () => s.pointerUp(),
    leave: () => s.pointerLeave(),
    wheel: (dy) => s.wheel(dy),
    loadImage: (file) => s.loadImage(file),
    progress: () => s.buildProgress(),
  };
};


/** Build the right engine for an effect, or null if this device cannot run it. */
export const createEngine = (
  def: EffectDef,
  canvas: HTMLCanvasElement,
  overlay: HTMLCanvasElement | null,
  params: Params,
  pointer: Pointer,
  lite: boolean,
): Engine | null => {
  try {
    if (def.kind === "2d") return make2d(canvas, def, params, pointer, lite);
    if (def.kind === "shader") return makeShader(canvas, def, params, pointer, lite);
    if (def.kind === "particles") return makeParticles(canvas, def, lite);
    if (def.kind === "sand3d") return makeSand(canvas, lite);
    if (def.kind === "scatter3d") return makeScatter(canvas, lite);
    return makeFluid(canvas, overlay, def, lite);
  } catch (err) {
    console.error(`[motion-lab] ${def.id} could not start`, err);
    return null;
  }
};
