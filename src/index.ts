/**
 * Motion Lab: particle, physics, fluid and shader effects as drop-in UI.
 *
 * React components:
 *   <Effect effect="aurora" />          any of the gallery's effects, by id
 *   <FluidBackground preset="neon" />   a live fluid page background
 *
 * The engines underneath are plain TypeScript with no React, for use in any
 * framework: FluidSim, ParticleField, Sand3D, Scatter3D, ShaderRunner.
 */
export { Effect, type EffectProps, type EffectHandle } from "./react/Effect";
export { FluidBackground, type FluidBackgroundProps } from "./react/FluidBackground";
export { FLUID_PRESETS, palette, type FluidPresetName, type FluidPreset } from "./react/fluidPresets";
export { createEngine, type Engine } from "./react/engines";

export { ALL_EFFECTS, CATEGORIES } from "./engines/effects/registry";
export type { EffectDef, Control, Params, Category } from "./engines/effects/core";

export { FluidSim, DEFAULT_FLUID, type FluidParams, type FluidQuality } from "./engines/fluid";
export { ParticleField, DEFAULT_PARTICLES, type ParticleParams, type ParticleMode } from "./engines/particles";
export { Sand3D, DEFAULT_SAND, type SandParams } from "./engines/sand3d";
export { Scatter3D, DEFAULT_SCATTER, type ScatterParams, type ScatterShape } from "./engines/scatter3d";
export { ShaderRunner } from "./engines/effects/shaderRunner";
