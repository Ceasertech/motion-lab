# Motion Lab

Particle, physics, fluid and shader effects as drop-in React UI elements. 72 effects, from a real GPU fluid simulation to a 3D sand sculpture you can blow apart with the cursor.

**Live demo:** https://ceasertech.github.io/motion-lab/

## Try it locally

```bash
npm install
npm run dev
```

Open the address it prints. The gallery lists every effect: pick one, tune the sliders, and copy the code from the **Use it** box.

## Use it in an app

Install it straight from this repository:

```bash
npm install github:Ceasertech/motion-lab
```

Then drop an effect in. It fills its container, so give the wrapper a size.

```tsx
import { Effect, FluidBackground } from "motion-lab";

// Any gallery effect, by id
<div style={{ position: "relative", height: 480 }}>
  <Effect effect="aurora" interactive={false} style={{ position: "absolute", inset: 0 }} />
</div>

// Tuned with the same values as the gallery sliders
<Effect effect="particle-scatter" params={{ sand: "gold", blow: 1.2 }} />

// A live fluid behind the whole page
<FluidBackground preset="neon" />
<FluidBackground colors={["#ff4fd8", "#38e8ff"]} blend="screen" />
```

### `<Effect>`

| Prop | What it does |
|---|---|
| `effect` | An effect id from the gallery, e.g. `"aurora"`, `"fireworks"`, `"particle-scatter"` |
| `params` | Slider values to change. Anything left out keeps its default. Changes apply live |
| `interactive` | Let the pointer stir, blow or click it. Default `true` |
| `paused` | Freeze on the current frame |
| `lite` | Force the lighter version. Default: automatic on phones and slower machines |
| `label` | Accessible name. Leave out for decorative backgrounds |

Decorative effects with `interactive={false}` allow clicks through to underlying controls. A ref gives `loadImage(file)`, which turns a picture into the figure for `particle-scatter` and `sand-3d`, and `restart()`.

### `<FluidBackground>`

| Prop | What it does |
|---|---|
| `preset` | `house`, `coral`, `goldSmoke`, `vapour`, `brass`, `cool`, `neon`, `poster`, `aurora`, `festival`, `arcade` |
| `colors` | Your own hex colours, instead of the preset's |
| `params` | Fine-tune the motion: `curl`, `dyeFade`, `force`, `splatRadius`... |
| `opacity`, `blend` | `multiply` tints a light page, `screen` makes a dark page glow |
| `fixed` | Cover the viewport (default) or fill the parent |
| `zIndex` | Put it above your artwork and below your text |

### Without React

The engines are plain TypeScript: `FluidSim`, `ParticleField`, `Sand3D`, `Scatter3D` and `ShaderRunner`, each with `start()`, `stop()` and `destroy()`. `createEngine(def, canvas, …)` builds any gallery effect onto a canvas.

## Good manners built in

- Effects pause when scrolled off screen or when the tab is hidden.
- Visitors who turn on reduced motion get a still frame; changing the preference while the component is mounted also stops or resumes its animation.
- Phones and slower machines get fewer particles and a lower resolution.
- Devices without WebGL show nothing rather than breaking the page. GPU resources are released after effects unmount or rebuild, including when React StrictMode replays mount effects.
- Uploaded pictures never leave the visitor's browser.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | The gallery, locally |
| `npm run build` | The gallery as a static site, in `dist-demo/` |
| `npm run build:lib` | The installable library, in `dist/` |
| `npm run typecheck` | Type-check everything |
| `npm test` | Run browser regression checks |
| `npm run test:unit` | Check WebGL resource-management logic |

Install the browser once with `npx playwright install chromium` before running the tests. The checks cover the public gallery, StrictMode, quality and preset changes, pause and reduced motion, click-through decorative effects, and fluid framebuffer resizing.
