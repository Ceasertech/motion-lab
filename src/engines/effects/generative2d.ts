import { clear, fade, hsl, hueFor, num, palette, rand, range, TAU, toggle, type EffectDef } from "./core";

// ── Game of Life ────────────────────────────────────────────────────────
const life: EffectDef = {
  id: "life",
  name: "Game of Life",
  category: "Generative",
  kind: "2d",
  blurb: "Conway's cellular automaton: cells live or die by counting neighbours. Drag to draw new life.",
  controls: [palette("ice"), range("cell", "Cell size", 4, 20, 1, 9), range("speed", "Generations a second", 2, 40, 1, 14), toggle("ghost", "Fading ghosts", true)],
  create(api) {
    let cols = 0;
    let rows = 0;
    let built = 0;
    let g = new Uint8Array(0);
    let age = new Float32Array(0);
    let acc = 0;
    const build = () => {
      built = num(api.params, "cell");
      cols = Math.ceil(api.w / built);
      rows = Math.ceil(api.h / built);
      g = new Uint8Array(cols * rows).map(() => (Math.random() < 0.22 ? 1 : 0));
      age = new Float32Array(cols * rows);
    };
    build();
    const paint = (x: number, y: number) => {
      const cx = Math.floor(x / built);
      const cy = Math.floor(y / built);
      for (let j = -1; j <= 1; j++)
        for (let i = -1; i <= 1; i++) {
          const X = (cx + i + cols) % cols;
          const Y = (cy + j + rows) % rows;
          if (Math.random() < 0.7) g[Y * cols + X] = 1;
        }
    };
    return {
      resize: build,
      frame(dt) {
        if (num(api.params, "cell") !== built) build();
        if (api.pointer.down) paint(api.pointer.x, api.pointer.y);
        acc += dt * num(api.params, "speed");
        while (acc >= 1) {
          acc -= 1;
          const n = new Uint8Array(g.length);
          for (let y = 0; y < rows; y++)
            for (let x = 0; x < cols; x++) {
              let c = 0;
              for (let j = -1; j <= 1; j++)
                for (let i = -1; i <= 1; i++) if (i || j) c += g[((y + j + rows) % rows) * cols + ((x + i + cols) % cols)];
              const idx = y * cols + x;
              n[idx] = c === 3 || (c === 2 && g[idx]) ? 1 : 0;
            }
          g = n;
        }
        clear(api, "#06070c");
        for (let i = 0; i < g.length; i++) {
          age[i] = g[i] ? Math.min(age[i] + dt, 4) : api.params.ghost ? Math.max(0, age[i] - dt * 2) * (age[i] > 0 ? 1 : 0) : 0;
          if (!g[i] && !(api.params.ghost && age[i] > 0)) continue;
          const x = (i % cols) * built;
          const y = Math.floor(i / cols) * built;
          api.ctx.fillStyle = g[i] ? hsl(hueFor(String(api.params.palette), Math.min(1, age[i] / 4)), 62) : hsl(hueFor(String(api.params.palette), 0.5), 40, 0.25 * Math.min(1, age[i]));
          api.ctx.fillRect(x + 1, y + 1, built - 2, built - 2);
        }
      },
      down(x, y) {
        paint(x, y);
      },
    };
  },
};

// ── Strange attractor ───────────────────────────────────────────────────
const attractor: EffectDef = {
  id: "attractor",
  name: "Strange attractor",
  category: "Generative",
  kind: "2d",
  blurb: "A Clifford attractor: one formula, iterated millions of times, builds up a silky shape. Click for a new shape.",
  controls: [palette("fire"), range("density", "Points a frame", 2000, 40000, 1000, 15000), range("exposure", "Exposure", 0.01, 0.2, 0.005, 0.05)],
  create(api) {
    let a = -1.4, b = 1.6, c = 1.0, d = 0.7;
    let x = 0.1, y = 0.1;
    const reset = () => {
      a = rand(-2, 2); b = rand(-2, 2); c = rand(-1.5, 1.5); d = rand(-1.5, 1.5);
      clear(api, "#040406");
    };
    clear(api, "#040406");
    return {
      resize: () => clear(api, "#040406"),
      frame() {
        const n = Math.round(num(api.params, "density") * (api.lite ? 0.4 : 1));
        const sx = api.w / 6;
        const sy = api.h / 6;
        api.ctx.globalCompositeOperation = "lighter";
        const e = num(api.params, "exposure");
        for (let i = 0; i < n; i++) {
          const nx = Math.sin(a * y) + c * Math.cos(a * x);
          const ny = Math.sin(b * x) + d * Math.cos(b * y);
          const hue = hueFor(String(api.params.palette), (Math.atan2(ny - y, nx - x) / TAU + 0.5) % 1);
          x = nx;
          y = ny;
          api.ctx.fillStyle = hsl(hue, 55, e);
          api.ctx.fillRect(api.w / 2 + x * sx, api.h / 2 + y * sy, 1, 1);
        }
      },
      down: reset,
    };
  },
};

// ── Harmonograph ────────────────────────────────────────────────────────
const harmonograph: EffectDef = {
  id: "harmonograph",
  name: "Harmonograph",
  category: "Generative",
  kind: "2d",
  blurb: "A pen swung by damped pendulums draws spiralling loops that slowly die away. Click for a new drawing.",
  controls: [palette(), range("speed", "Drawing speed", 1, 20, 1, 6), range("damping", "Fade", 0.0005, 0.01, 0.0005, 0.002)],
  create(api) {
    let t = 0;
    let f: number[] = [];
    let ph: number[] = [];
    let last: [number, number] | null = null;
    const reset = () => {
      t = 0;
      const base = Math.floor(rand(2, 5));
      f = [base + rand(-0.02, 0.02), base + rand(-0.02, 0.02), base + 1 + rand(-0.02, 0.02), base + rand(-0.02, 0.02)];
      ph = Array.from({ length: 4 }, () => rand(TAU));
      last = null;
      clear(api, "#f3efe6");
    };
    reset();
    return {
      resize: reset,
      frame() {
        const R = Math.min(api.w, api.h) * 0.22;
        const dmp = num(api.params, "damping");
        api.ctx.lineWidth = 0.8;
        for (let i = 0; i < num(api.params, "speed") * 20; i++) {
          t += 0.01;
          const e = Math.exp(-dmp * t * 10);
          const x = api.w / 2 + R * e * (Math.sin(t * f[0] + ph[0]) + Math.sin(t * f[1] + ph[1]));
          const y = api.h / 2 + R * e * (Math.sin(t * f[2] + ph[2]) + Math.sin(t * f[3] + ph[3]));
          if (last) {
            api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), (t * 0.01) % 1), 40, 0.5);
            api.ctx.beginPath();
            api.ctx.moveTo(last[0], last[1]);
            api.ctx.lineTo(x, y);
            api.ctx.stroke();
          }
          last = [x, y];
        }
        if (Math.exp(-dmp * t * 10) < 0.02) reset();
      },
      down: reset,
    };
  },
};

// ── Flow painting ───────────────────────────────────────────────────────
const flowPaint: EffectDef = {
  id: "flow-paint",
  name: "Flow painting",
  category: "Generative",
  kind: "2d",
  blurb: "Brush strokes follow an invisible current and build up into a painting. Click to start a fresh canvas.",
  controls: [palette("brand"), range("brushes", "Brushes", 50, 1500, 50, 400), range("scale", "Current size", 0.001, 0.01, 0.0005, 0.003), range("opacity", "Ink", 0.01, 0.3, 0.01, 0.06)],
  create(api) {
    let seed = rand(1000);
    let bs: { x: number; y: number; s: number }[] = [];
    const reset = () => {
      seed = rand(1000);
      bs = Array.from({ length: 1500 }, () => ({ x: rand(api.w), y: rand(api.h), s: rand() }));
      clear(api, "#efe9dc");
    };
    reset();
    return {
      resize: reset,
      frame() {
        const sc = num(api.params, "scale");
        api.ctx.lineWidth = 1.2;
        for (let i = 0; i < Math.round(num(api.params, "brushes") * (api.lite ? 0.5 : 1)); i++) {
          const b = bs[i];
          const a = (Math.sin(b.x * sc + seed) + Math.cos(b.y * sc * 1.3 + seed * 0.7) + Math.sin((b.x + b.y) * sc * 0.5)) * Math.PI;
          const nx = b.x + Math.cos(a) * 2;
          const ny = b.y + Math.sin(a) * 2;
          api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), b.s), 45, num(api.params, "opacity"), 65);
          api.ctx.beginPath();
          api.ctx.moveTo(b.x, b.y);
          api.ctx.lineTo(nx, ny);
          api.ctx.stroke();
          b.x = nx;
          b.y = ny;
          if (b.x < 0 || b.x > api.w || b.y < 0 || b.y > api.h || Math.random() < 0.002) {
            b.x = rand(api.w);
            b.y = rand(api.h);
          }
        }
      },
      down: reset,
    };
  },
};

// ── Spirograph ──────────────────────────────────────────────────────────
const spirograph: EffectDef = {
  id: "spirograph",
  name: "Spirograph",
  category: "Generative",
  kind: "2d",
  blurb: "A wheel rolling inside a ring, the classic toy. Change the gear sizes to get different flowers.",
  controls: [palette(), range("ring", "Ring teeth", 40, 150, 1, 96), range("wheel", "Wheel teeth", 10, 90, 1, 52), range("pen", "Pen position", 0.1, 1, 0.05, 0.75), range("speed", "Speed", 1, 30, 1, 8)],
  create(api) {
    let t = 0;
    let key = "";
    let last: [number, number] | null = null;
    return {
      resize: () => { key = ""; },
      frame() {
        const R = num(api.params, "ring");
        const r = num(api.params, "wheel");
        const p = num(api.params, "pen");
        const k2 = `${R}:${r}:${p}`;
        if (k2 !== key) {
          key = k2;
          t = 0;
          last = null;
          clear(api, "#07070d");
        }
        const S = (Math.min(api.w, api.h) * 0.45) / R;
        api.ctx.lineWidth = 1;
        for (let i = 0; i < num(api.params, "speed") * 10; i++) {
          t += 0.02;
          const x = api.w / 2 + S * ((R - r) * Math.cos(t) + p * r * Math.cos(((R - r) / r) * t));
          const y = api.h / 2 + S * ((R - r) * Math.sin(t) - p * r * Math.sin(((R - r) / r) * t));
          if (last) {
            api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), (t * 0.005) % 1), 62, 0.8);
            api.ctx.beginPath();
            api.ctx.moveTo(last[0], last[1]);
            api.ctx.lineTo(x, y);
            api.ctx.stroke();
          }
          last = [x, y];
        }
      },
    };
  },
};

// ── Truchet ─────────────────────────────────────────────────────────────
const truchet: EffectDef = {
  id: "truchet",
  name: "Truchet maze",
  category: "Generative",
  kind: "2d",
  blurb: "Tiles of quarter-circles that join into endless winding paths. Tiles flip near the pointer.",
  controls: [palette("brand"), range("size", "Tile size", 16, 80, 2, 36), range("flip", "Flips a second", 0, 60, 1, 8), range("width", "Line width", 1, 14, 1, 4)],
  create(api) {
    let tiles = new Uint8Array(0);
    let anim = new Float32Array(0);
    let cols = 0;
    let built = 0;
    let t = 0;
    const build = () => {
      built = num(api.params, "size");
      cols = Math.ceil(api.w / built);
      const rows = Math.ceil(api.h / built);
      tiles = new Uint8Array(cols * rows).map(() => (Math.random() < 0.5 ? 1 : 0));
      anim = new Float32Array(cols * rows).map((_, i) => tiles[i]);
    };
    build();
    return {
      resize: build,
      frame(dt) {
        t += dt;
        if (num(api.params, "size") !== built) build();
        const flips = num(api.params, "flip") * dt;
        const count = Math.floor(flips) + (Math.random() < flips % 1 ? 1 : 0);
        for (let i = 0; i < count; i++) {
          const j = Math.floor(rand(tiles.length));
          tiles[j] ^= 1;
        }
        if (api.pointer.inside) {
          const j = Math.floor(api.pointer.y / built) * cols + Math.floor(api.pointer.x / built);
          if (j >= 0 && j < tiles.length && Math.random() < 0.3) tiles[j] ^= 1;
        }
        clear(api, "#0a0a10");
        const s = built;
        api.ctx.lineWidth = num(api.params, "width");
        api.ctx.lineCap = "round";
        for (let i = 0; i < tiles.length; i++) {
          anim[i] += (tiles[i] - anim[i]) * 0.15;
          const x = (i % cols) * s;
          const y = Math.floor(i / cols) * s;
          api.ctx.save();
          api.ctx.translate(x + s / 2, y + s / 2);
          api.ctx.rotate(anim[i] * (Math.PI / 2));
          api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), ((x + y) / (api.w + api.h) + t * 0.05) % 1), 60);
          api.ctx.beginPath();
          api.ctx.arc(-s / 2, -s / 2, s / 2, 0, Math.PI / 2);
          api.ctx.stroke();
          api.ctx.beginPath();
          api.ctx.arc(s / 2, s / 2, s / 2, Math.PI, Math.PI * 1.5);
          api.ctx.stroke();
          api.ctx.restore();
        }
      },
    };
  },
};

// ── Fractal tree ────────────────────────────────────────────────────────
const tree: EffectDef = {
  id: "tree",
  name: "Fractal tree",
  category: "Generative",
  kind: "2d",
  blurb: "A recursive tree swaying in the wind. Move the pointer sideways to push the wind.",
  controls: [range("depth", "Branching depth", 4, 12, 1, 9), range("angle", "Branch angle", 5, 60, 1, 24), range("shrink", "Branch shrink", 0.55, 0.82, 0.01, 0.7), toggle("blossom", "Blossom", true)],
  create(api) {
    let t = 0;
    let wind = 0;
    return {
      frame(dt) {
        t += dt;
        const target = api.pointer.inside ? (api.pointer.x / api.w - 0.5) * 0.5 : Math.sin(t * 0.6) * 0.08;
        wind += (target - wind) * 0.04;
        clear(api, "#0b0d10");
        const depth = num(api.params, "depth") - (api.lite ? 2 : 0);
        const ang = (num(api.params, "angle") * Math.PI) / 180;
        const sh = num(api.params, "shrink");
        const branch = (x: number, y: number, len: number, a: number, d: number) => {
          const sway = wind * (depth - d + 1) * 0.12 + Math.sin(t * 1.7 + d) * 0.01 * (depth - d);
          const x2 = x + Math.sin(a + sway) * len;
          const y2 = y - Math.cos(a + sway) * len;
          api.ctx.strokeStyle = `rgba(${180 - d * 8},${140 + d * 6},${110},${0.9})`;
          api.ctx.lineWidth = Math.max(0.6, d * 1.1);
          api.ctx.beginPath();
          api.ctx.moveTo(x, y);
          api.ctx.lineTo(x2, y2);
          api.ctx.stroke();
          if (d <= 1) {
            if (api.params.blossom) {
              api.ctx.fillStyle = "rgba(255,170,200,0.75)";
              api.ctx.beginPath();
              api.ctx.arc(x2, y2, 2.6, 0, TAU);
              api.ctx.fill();
            }
            return;
          }
          branch(x2, y2, len * sh, a + sway - ang, d - 1);
          branch(x2, y2, len * sh, a + sway + ang, d - 1);
        };
        branch(api.w / 2, api.h, api.h * 0.24, 0, depth);
      },
    };
  },
};

// ── Circle packing ──────────────────────────────────────────────────────
const packing: EffectDef = {
  id: "packing",
  name: "Circle packing",
  category: "Generative",
  kind: "2d",
  blurb: "Circles grow until they touch a neighbour, filling the space like bubbles in foam. Click to start over.",
  controls: [palette("brand"), range("rate", "New circles a frame", 1, 30, 1, 8), range("max", "Largest circle", 10, 200, 5, 70), toggle("fill", "Filled", false)],
  create(api) {
    let cs: { x: number; y: number; r: number; grow: boolean; hue: number }[] = [];
    const reset = () => { cs = []; };
    return {
      resize: reset,
      frame() {
        if (cs.length < 2500)
          for (let i = 0; i < num(api.params, "rate"); i++) {
            const x = rand(api.w);
            const y = rand(api.h);
            if (cs.every((c) => Math.hypot(c.x - x, c.y - y) > c.r + 2)) cs.push({ x, y, r: 1, grow: true, hue: hueFor(String(api.params.palette)) });
          }
        const max = num(api.params, "max");
        for (const c of cs) {
          if (!c.grow) continue;
          c.r += 0.6;
          if (c.r > max || c.x - c.r < 0 || c.x + c.r > api.w || c.y - c.r < 0 || c.y + c.r > api.h || cs.some((o) => o !== c && Math.hypot(o.x - c.x, o.y - c.y) < o.r + c.r + 1)) c.grow = false;
        }
        clear(api, "#0a0a0f");
        for (const c of cs) {
          api.ctx.beginPath();
          api.ctx.arc(c.x, c.y, c.r, 0, TAU);
          if (api.params.fill) {
            api.ctx.fillStyle = hsl(c.hue, 55, 0.85);
            api.ctx.fill();
          } else {
            api.ctx.strokeStyle = hsl(c.hue, 62, 0.9);
            api.ctx.lineWidth = 1.5;
            api.ctx.stroke();
          }
        }
      },
      down: reset,
    };
  },
};

// ── Wave lines ──────────────────────────────────────────────────────────
const waveLines: EffectDef = {
  id: "wave-lines",
  name: "Ridge lines",
  category: "Generative",
  kind: "2d",
  blurb: "Stacked lines with a pulse in the middle, after the famous album cover. The pointer raises the ridge under it.",
  controls: [range("lines", "Lines", 10, 80, 1, 40), range("height", "Peak height", 10, 160, 5, 70), range("speed", "Speed", 0, 3, 0.05, 0.8), toggle("light", "Light paper", false)],
  create(api) {
    let t = 0;
    return {
      frame(dt) {
        t += dt * num(api.params, "speed");
        const light = !!api.params.light;
        clear(api, light ? "#efe9dc" : "#060608");
        const n = num(api.params, "lines");
        const H = num(api.params, "height");
        const top = api.h * 0.15;
        const gap = (api.h * 0.75) / n;
        api.ctx.lineWidth = 1.4;
        for (let i = 0; i < n; i++) {
          const base = top + i * gap;
          api.ctx.beginPath();
          for (let x = api.w * 0.15; x <= api.w * 0.85; x += 4) {
            const u = (x - api.w * 0.15) / (api.w * 0.7);
            const env = Math.pow(Math.sin(u * Math.PI), 6);
            const near = api.pointer.inside ? Math.exp(-((x - api.pointer.x) ** 2 + (base - api.pointer.y) ** 2) / 8000) : 0;
            const n1 = Math.sin(x * 0.03 + t * 2 + i * 1.7) * 0.5 + Math.sin(x * 0.071 - t * 1.3 + i) * 0.5;
            const y = base - Math.abs(n1) * H * (env + near);
            if (x === api.w * 0.15) api.ctx.moveTo(x, y);
            else api.ctx.lineTo(x, y);
          }
          api.ctx.fillStyle = light ? "#efe9dc" : "#060608";
          api.ctx.lineTo(api.w * 0.85, base + 4);
          api.ctx.lineTo(api.w * 0.15, base + 4);
          api.ctx.fill();
          api.ctx.strokeStyle = light ? "#1a1814" : "#eae6dc";
          api.ctx.stroke();
        }
      },
    };
  },
};

// ── Rings ───────────────────────────────────────────────────────────────
const rings: EffectDef = {
  id: "rings",
  name: "Orbiting rings",
  category: "Generative",
  kind: "2d",
  blurb: "Concentric rings of dots turning at different speeds, falling in and out of alignment.",
  controls: [palette(), range("rings", "Rings", 3, 30, 1, 14), range("dots", "Dots per ring", 3, 40, 1, 12), range("speed", "Speed", 0, 3, 0.05, 0.6)],
  create(api) {
    let t = 0;
    return {
      frame(dt) {
        t += dt * num(api.params, "speed");
        fade(api, 0.25, "6,6,10");
        const R = Math.min(api.w, api.h) * 0.46;
        const n = num(api.params, "rings");
        api.ctx.globalCompositeOperation = "lighter";
        for (let i = 1; i <= n; i++) {
          const r = (i / n) * R;
          const dots = num(api.params, "dots") + i;
          for (let j = 0; j < dots; j++) {
            const a = (j / dots) * TAU + t * (1 + i * 0.15) * (i % 2 ? 1 : -1);
            api.ctx.fillStyle = hsl(hueFor(String(api.params.palette), i / n), 62, 0.9);
            api.ctx.beginPath();
            api.ctx.arc(api.w / 2 + Math.cos(a) * r, api.h / 2 + Math.sin(a) * r, 2.2, 0, TAU);
            api.ctx.fill();
          }
        }
      },
    };
  },
};

// ── Langton's ant ───────────────────────────────────────────────────────
const ant: EffectDef = {
  id: "ant",
  name: "Langton's ant",
  category: "Generative",
  kind: "2d",
  blurb: "One ant, two rules: turn right on white, left on black, flip the cell. Chaos for ten thousand steps, then it builds a highway.",
  controls: [range("speed", "Steps a frame", 1, 500, 1, 120), range("cell", "Cell size", 2, 10, 1, 4), range("ants", "Ants", 1, 6, 1, 1)],
  create(api) {
    let cols = 0;
    let rows = 0;
    let built = 0;
    let grid = new Uint8Array(0);
    let ants: { x: number; y: number; d: number }[] = [];
    const build = () => {
      built = num(api.params, "cell");
      cols = Math.floor(api.w / built);
      rows = Math.floor(api.h / built);
      grid = new Uint8Array(cols * rows);
      ants = Array.from({ length: num(api.params, "ants") }, (_, i) => ({ x: Math.floor(cols / 2) + i * 7, y: Math.floor(rows / 2), d: i % 4 }));
      clear(api, "#efe9dc");
    };
    build();
    return {
      resize: build,
      frame() {
        if (num(api.params, "cell") !== built || num(api.params, "ants") !== ants.length) build();
        const s = built;
        for (let i = 0; i < num(api.params, "speed"); i++)
          for (const a of ants) {
            const idx = a.y * cols + a.x;
            a.d = (a.d + (grid[idx] ? 3 : 1)) % 4;
            grid[idx] ^= 1;
            api.ctx.fillStyle = grid[idx] ? "#1b1a17" : "#efe9dc";
            api.ctx.fillRect(a.x * s, a.y * s, s, s);
            a.x = (a.x + [0, 1, 0, -1][a.d] + cols) % cols;
            a.y = (a.y + [-1, 0, 1, 0][a.d] + rows) % rows;
          }
        for (const a of ants) {
          api.ctx.fillStyle = "#c8553d";
          api.ctx.fillRect(a.x * s, a.y * s, s, s);
        }
      },
      down: build,
    };
  },
};

// ── Lissajous ───────────────────────────────────────────────────────────
const lissajous: EffectDef = {
  id: "lissajous",
  name: "Lissajous knots",
  category: "Generative",
  kind: "2d",
  blurb: "Two waves at right angles trace knots and loops. Slightly off-ratio frequencies make them slowly turn.",
  controls: [palette("ice"), range("fx", "X frequency", 1, 9, 1, 3), range("fy", "Y frequency", 1, 9, 1, 4), range("drift", "Drift", 0, 0.05, 0.001, 0.01), range("trail", "Trail", 0.02, 0.5, 0.01, 0.08)],
  create(api) {
    let t = 0;
    let last: [number, number] | null = null;
    return {
      frame(dt) {
        fade(api, num(api.params, "trail"), "5,6,10");
        const fx = num(api.params, "fx");
        const fy = num(api.params, "fy");
        const R = Math.min(api.w, api.h) * 0.42;
        api.ctx.lineWidth = 2;
        for (let i = 0; i < 60; i++) {
          t += dt / 20;
          const ph = t * num(api.params, "drift") * 60;
          const x = api.w / 2 + Math.sin(fx * t * 4 + ph) * R;
          const y = api.h / 2 + Math.sin(fy * t * 4) * R;
          if (last) {
            api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), (t * 0.3) % 1), 62);
            api.ctx.beginPath();
            api.ctx.moveTo(last[0], last[1]);
            api.ctx.lineTo(x, y);
            api.ctx.stroke();
          }
          last = [x, y];
        }
      },
    };
  },
};

export const GENERATIVE_EFFECTS: EffectDef[] = [life, attractor, harmonograph, flowPaint, spirograph, truchet, tree, packing, waveLines, rings, ant, lissajous];
