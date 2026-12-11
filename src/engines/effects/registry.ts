import type { Control, EffectDef } from "./core";
import { range, toggle } from "./core";
import { PARTICLE_EFFECTS } from "./particles2d";
import { PHYSICS_EFFECTS } from "./physics2d";
import { GENERATIVE_EFFECTS } from "./generative2d";
import { SHADER_EFFECTS } from "./shaders";

// Fluid controls use FluidParams' own keys, so slider values drop straight in.
const fluidControls = (colorMode: string, over: Partial<Record<string, number | boolean>> = {}): Control[] => [
  { key: "colorMode", label: "Colour", type: "choice", options: ["rainbow", "brand", "ink", "mono"], value: colorMode },
  range("curl", "Swirl", 0, 60, 1, Number(over.curl ?? 28)),
  range("dyeFade", "Colour lingers", 0.9, 1, 0.001, Number(over.dyeFade ?? 0.985)),
  range("velocityFade", "Motion lingers", 0.9, 1, 0.001, Number(over.velocityFade ?? 0.995)),
  range("splatRadius", "Brush size", 0.05, 1, 0.01, Number(over.splatRadius ?? 0.22)),
  range("force", "Push", 1000, 12000, 500, Number(over.force ?? 6000)),
  toggle("shading", "Shading", Boolean(over.shading ?? true)),
  toggle("autoSplats", "Stirs itself when idle", Boolean(over.autoSplats ?? true)),
];

const fluid = (id: string, name: string, blurb: string, colorMode: string, over: Partial<Record<string, number | boolean>> = {}, sparks = false): EffectDef => {
  const controls = fluidControls(colorMode, over);
  return {
    id,
    name,
    category: "Fluid",
    kind: "fluid",
    blurb,
    controls,
    sparks,
    fluid: Object.fromEntries(controls.map((c) => [c.key, c.value])),
  };
};

const FLUID_EFFECTS: EffectDef[] = [
  fluid("fluid", "Rainbow fluid", "A real fluid simulation on the graphics card. Drag to stir the dye; it swirls, folds and settles.", "rainbow"),
  fluid("fluid-smoke", "Smoke", "The same physics with pale dye and little swirl, so it drifts like smoke.", "mono", { curl: 6, dyeFade: 0.993, velocityFade: 0.99, shading: false, splatRadius: 0.4, force: 3000 }),
  fluid("fluid-ink", "Ink in water", "Dark pigment blooming on pale paper, like ink dropped in a glass.", "ink", { curl: 14, dyeFade: 0.997, velocityFade: 0.98, splatRadius: 0.3, force: 3500 }),
  fluid("fluid-neon", "Neon swirl", "Tight, violent vortices and bright colour. Fling it hard.", "rainbow", { curl: 55, dyeFade: 0.98, force: 9000, splatRadius: 0.15 }),
  fluid("fluid-brand", "House colours", "Calm swirls in the site's own palette, the gentlest option for a page background.", "brand", { curl: 12, dyeFade: 0.99, velocityFade: 0.992, force: 4000, splatRadius: 0.35 }),
  fluid("fluid-sparks", "Fluid and sparks", "Fluid underneath, sparks on top: drag to stir, click to throw sparks through the colour.", "brand", { curl: 18, dyeFade: 0.975, autoSplats: false }, true),
];

// The four behaviours of the original particle field.
const particleControls = (mode: string): Control[] => [
  { key: "colorMode", label: "Colour", type: "choice", options: ["rainbow", "brand", "mono"], value: "rainbow" },
  ...(mode === "sparks" ? [] : [range("count", "Particles", 50, 3000, 50, mode === "constellation" ? 160 : 900)]),
  range("speed", "Speed", 0.2, 3, 0.1, 1),
  range("size", "Size", 0.5, 5, 0.1, 1.6),
  range("trails", "Trails", 0, 0.97, 0.01, mode === "constellation" ? 0 : mode === "sparks" ? 0.75 : 0.88),
  range("reach", "Pointer reach", 40, 320, 10, 140),
  toggle("glow", "Glow where they overlap", mode !== "constellation"),
];

const particle = (mode: "flow" | "swarm" | "sparks" | "constellation", name: string, blurb: string): EffectDef => {
  const controls = particleControls(mode);
  return {
    id: `field-${mode}`,
    name,
    category: "Particles",
    kind: "particles",
    blurb,
    controls,
    particles: { mode, ...Object.fromEntries(controls.map((c) => [c.key, c.value])) },
  };
};

const FIELD_EFFECTS: EffectDef[] = [
  particle("flow", "Flow field", "Streams of particles riding an invisible current; the pointer parts them like a hand through smoke."),
  particle("swarm", "Swarm", "Particles that orbit and chase the pointer."),
  particle("sparks", "Sparks", "Click or drag to throw bursts of sparks that fall under gravity."),
  particle("constellation", "Constellation", "Slow drifters joined by lines when they come close."),
];

// The 3D sandbox. Control keys match SandParams, so values drop straight in.
const SAND_3D: EffectDef = {
  id: "sand-3d",
  name: "3D sandbox",
  category: "3D",
  kind: "sand3d",
  blurb:
    "Pour sand into a tray and watch it pile into cones and slide in avalanches. Pick Pour to pour where you hold, Dig to scoop and fling it, or Orbit to drag the camera round. Scroll to zoom.",
  controls: [
    { key: "tool", label: "Tool", type: "choice", options: ["pour", "dig", "orbit"], value: "pour" },
    { key: "palette", label: "Sand", type: "choice", options: ["layers", "desert", "brand", "glass", "volcanic"], value: "layers" },
    range("rate", "Pour rate", 100, 3000, 50, 900),
    range("spread", "Stream width", 0.005, 0.2, 0.005, 0.04),
    range("grain", "Grain size", 0.4, 3, 0.1, 1),
    range("repose", "Steepest slope (degrees)", 15, 60, 1, 33),
    range("wind", "Wind", -3, 3, 0.1, 0),
    range("gravity", "Gravity", 0.5, 6, 0.1, 2.2),
    { key: "edges", label: "Tray edges", type: "choice", options: ["walls", "spill"], value: "walls" },
    toggle("autoPour", "Pours on its own", true),
    toggle("autoRotate", "Slowly turns", true),
    range("relief", "Picture relief", 0, 3, 0.1, 1),
  ],
};

// Particle scatter: a figure of sand grains the cursor blows through.
const SCATTER_3D: EffectDef = {
  id: "particle-scatter",
  name: "Particle scatter",
  category: "3D",
  kind: "scatter3d",
  blurb:
    "A figure made of sand grains. Move the cursor through it and the sand blows away, then drifts back into shape. Upload a picture and it becomes the figure. Drag to turn it, scroll to zoom.",
  controls: [
    { key: "shape", label: "Figure", type: "choice", options: ["sculpture", "sphere", "name", "picture"], value: "sculpture" },
    { key: "sand", label: "Sand", type: "choice", options: ["sand", "marble", "gold", "ember", "ice"], value: "sand" },
    range("blow", "Blow strength", 0.2, 4, 0.1, 0.8),
    range("reach", "Cursor reach", 20, 200, 5, 60),
    range("reform", "Reforms how fast", 0.2, 3, 0.1, 1),
    range("linger", "Hangs in the air", 0.2, 4, 0.1, 1.2),
    range("size", "Grain size", 0.5, 3, 0.1, 1),
    range("density", "Grains", 0.2, 1, 0.05, 1),
    range("tint", "Sand over picture colours", 0, 1, 0.05, 0.15),
    range("depth", "Picture depth", 0, 3, 0.1, 1),
    toggle("autoRotate", "Slowly turns", true),
  ],
};

export const ALL_EFFECTS: EffectDef[] = [
  SCATTER_3D,
  SAND_3D,
  ...FLUID_EFFECTS,
  ...FIELD_EFFECTS,
  ...PARTICLE_EFFECTS,
  ...PHYSICS_EFFECTS,
  ...GENERATIVE_EFFECTS,
  ...SHADER_EFFECTS,
];

export const CATEGORIES = ["3D", "Fluid", "Particles", "Physics", "Generative", "Shaders"] as const;
