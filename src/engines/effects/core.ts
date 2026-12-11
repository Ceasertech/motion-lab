/**
 * Shared shape for every lab effect.
 *
 * An effect is data plus, depending on its kind, a factory (Canvas 2D), a
 * fragment shader (WebGL) or fluid settings. The gallery reads `controls`
 * to build its sliders, and writes slider values straight into `params`,
 * which effects read every frame, so tweaks are live with no restart.
 */
import type { FluidParams } from "../fluid";
import type { ParticleParams } from "../particles";

export type Category = "3D" | "Particles" | "Physics" | "Generative" | "Shaders" | "Fluid";

export type Control =
  | { key: string; label: string; type: "range"; min: number; max: number; step: number; value: number }
  | { key: string; label: string; type: "toggle"; value: boolean }
  | { key: string; label: string; type: "choice"; options: string[]; value: string };

export type Params = Record<string, number | boolean | string>;

export type Pointer = {
  x: number;
  y: number;
  /** Position on the previous frame, for velocity. */
  px: number;
  py: number;
  down: boolean;
  /** False until the pointer first enters, and after it leaves. */
  inside: boolean;
};

/** What a Canvas 2D effect gets to work with. Width and height track resizes. */
export type Api = {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  pointer: Pointer;
  params: Params;
  lite: boolean;
  /** Seconds since the effect started. */
  time: number;
};

export type Instance = {
  frame: (dt: number) => void;
  down?: (x: number, y: number) => void;
  up?: () => void;
  resize?: () => void;
};

type Base = { id: string; name: string; category: Category; blurb: string; controls: Control[] };

export type EffectDef =
  | (Base & { kind: "2d"; create: (api: Api) => Instance })
  | (Base & { kind: "shader"; frag: string })
  | (Base & { kind: "fluid"; fluid: Partial<FluidParams>; sparks?: boolean })
  | (Base & { kind: "particles"; particles: Partial<ParticleParams> })
  | (Base & { kind: "sand3d" })
  | (Base & { kind: "scatter3d" });

// ── Small helpers used across effects ───────────────────────────────────

export const rand = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const TAU = Math.PI * 2;

/** Paint a translucent veil over the frame: the shorter the veil, the longer the trails. */
export const fade = (api: Api, alpha: number, color = "6,6,10") => {
  api.ctx.globalCompositeOperation = "source-over";
  api.ctx.fillStyle = `rgba(${color},${alpha})`;
  api.ctx.fillRect(0, 0, api.w, api.h);
};

export const clear = (api: Api, color = "#06060a") => {
  api.ctx.globalCompositeOperation = "source-over";
  api.ctx.fillStyle = color;
  api.ctx.fillRect(0, 0, api.w, api.h);
};

/** Palettes: a hue picker per palette name. */
export const PALETTES = ["rainbow", "brand", "fire", "ice", "mono"] as const;
const BRAND = [18, 40, 175, 265, 140];
export const hueFor = (palette: string, seed = Math.random()): number => {
  switch (palette) {
    case "brand":
      return BRAND[Math.floor(seed * BRAND.length) % BRAND.length];
    case "fire":
      return 5 + seed * 45;
    case "ice":
      return 185 + seed * 40;
    case "mono":
      return -1;
    default:
      return seed * 360;
  }
};
export const hsl = (hue: number, light = 62, alpha = 1, sat = 90) =>
  hue < 0 ? `rgba(236,233,226,${alpha})` : `hsla(${hue},${sat}%,${light}%,${alpha})`;

export const palette = (value = "rainbow"): Control => ({
  key: "palette",
  label: "Colour",
  type: "choice",
  options: [...PALETTES],
  value,
});

export const range = (key: string, label: string, min: number, max: number, step: number, value: number): Control => ({
  key,
  label,
  type: "range",
  min,
  max,
  step,
  value,
});

export const toggle = (key: string, label: string, value: boolean): Control => ({ key, label, type: "toggle", value });

export const num = (p: Params, k: string) => Number(p[k]);
