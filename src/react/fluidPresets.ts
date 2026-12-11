import type { FluidParams } from "../engines/fluid";

/**
 * Ready-made looks for <FluidBackground>. Each is a palette plus how the
 * fluid moves. `blend` says how it sits on the page: "multiply" tints a light
 * page like watercolour, "screen" makes a dark page glow.
 */
export type FluidPresetName =
  | "house"
  | "coral"
  | "goldSmoke"
  | "vapour"
  | "brass"
  | "cool"
  | "neon"
  | "poster"
  | "aurora"
  | "festival"
  | "arcade";

export type FluidPreset = {
  opacity: number;
  blend: "multiply" | "screen" | "normal";
  params: Partial<FluidParams>;
};

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** Turn hex colours into the fluid's palette format. */
export const palette = (...hex: string[]) => hex.map(rgb);

export const FLUID_PRESETS: Record<FluidPresetName, FluidPreset> = {
  // Calm swirls in warm house colours. For light pages.
  house: { opacity: 0.6, blend: "multiply", params: { palette: palette("#c86b4d", "#d9a84d", "#59b3ad", "#8c6bd9"), curl: 12, dyeFade: 0.985, velocityFade: 0.99, splatRadius: 0.35, force: 3500 } },
  // Livelier coral and teal swirl. Light pages.
  coral: { opacity: 0.5, blend: "multiply", params: { palette: palette("#e0704f", "#4fb8c9", "#e8b04a"), curl: 34, dyeFade: 0.98, velocityFade: 0.99, splatRadius: 0.22, force: 5000 } },
  // Warm gold smoke in late sun. Dark pages.
  goldSmoke: { opacity: 0.55, blend: "screen", params: { palette: palette("#d4a24c", "#e8c27a", "#b8643a", "#f2e3c4"), curl: 8, dyeFade: 0.99, velocityFade: 0.99, splatRadius: 0.45, force: 3000, shading: false } },
  // Thin teal and rose vapour. Light pages.
  vapour: { opacity: 0.55, blend: "multiply", params: { palette: palette("#4fb3a6", "#c27a8f", "#7a9fd6"), curl: 6, dyeFade: 0.988, velocityFade: 0.99, splatRadius: 0.4, force: 3000, shading: false } },
  // Brass and terracotta. Light pages.
  brass: { opacity: 0.5, blend: "multiply", params: { palette: palette("#c9934a", "#b8643a", "#7a8f6b"), curl: 16, dyeFade: 0.985, velocityFade: 0.99, splatRadius: 0.3, force: 4000 } },
  // Cool, tidy blues. Light pages.
  cool: { opacity: 0.5, blend: "multiply", params: { palette: palette("#3f7fd6", "#5fb0d9", "#8aa0b8"), curl: 10, dyeFade: 0.985, velocityFade: 0.99, splatRadius: 0.3, force: 3500 } },
  // Bright cyan and violet vortices. Dark pages.
  neon: { opacity: 0.5, blend: "screen", params: { palette: palette("#38d9f5", "#8a6bff", "#5ff2c0"), curl: 45, dyeFade: 0.98, velocityFade: 0.99, splatRadius: 0.18, force: 6000 } },
  // Poster-paint primaries. Light pages.
  poster: { opacity: 0.45, blend: "multiply", params: { palette: palette("#e8c22e", "#e0523f", "#3fa7d6"), curl: 20, dyeFade: 0.982, velocityFade: 0.99, splatRadius: 0.25, force: 4500 } },
  // Aurora violets and teals. Light pages.
  aurora: { opacity: 0.5, blend: "multiply", params: { palette: palette("#9b6bff", "#4fd1c5", "#d96bc2"), curl: 26, dyeFade: 0.985, velocityFade: 0.99, splatRadius: 0.28, force: 4500 } },
  // Festival green, pink and gold. Light pages.
  festival: { opacity: 0.5, blend: "multiply", params: { palette: palette("#3fbf6f", "#f05fa0", "#f2c14e"), curl: 28, dyeFade: 0.982, velocityFade: 0.99, splatRadius: 0.25, force: 5000 } },
  // Arcade neon, the wildest. Dark pages.
  arcade: { opacity: 0.55, blend: "screen", params: { palette: palette("#ff4fd8", "#38e8ff", "#a56bff"), curl: 50, dyeFade: 0.98, velocityFade: 0.99, splatRadius: 0.18, force: 7000 } },
};
