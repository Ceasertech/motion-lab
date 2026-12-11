import { clamp, clear, fade, hsl, hueFor, num, palette, rand, range, TAU, toggle, type EffectDef } from "./core";

// ── Bouncing balls ──────────────────────────────────────────────────────
const balls: EffectDef = {
  id: "balls",
  name: "Ball pit",
  category: "Physics",
  kind: "2d",
  blurb: "Balls with gravity, bounce and collisions. Grab one and throw it; click empty space to drop a new one.",
  controls: [palette("brand"), range("gravity", "Gravity", 0, 1, 0.02, 0.35), range("bounce", "Bounciness", 0.1, 1, 0.02, 0.75), range("count", "Starting balls", 5, 80, 1, 30)],
  create(api) {
    type B = { x: number; y: number; vx: number; vy: number; r: number; hue: number };
    const make = (x = rand(api.w), y = rand(api.h * 0.5)): B => ({ x, y, vx: rand(-3, 3), vy: 0, r: rand(12, 30), hue: hueFor(String(api.params.palette)) });
    const bs: B[] = Array.from({ length: num(api.params, "count") }, () => make());
    let held: B | null = null;
    return {
      frame(dt) {
        const k = Math.min(dt * 60, 2);
        const g = num(api.params, "gravity");
        const e = num(api.params, "bounce");
        clear(api, "#0b0b10");
        for (const b of bs) {
          if (b === held) {
            b.vx = (api.pointer.x - b.x) * 0.5;
            b.vy = (api.pointer.y - b.y) * 0.5;
          } else b.vy += g * k;
          b.x += b.vx * k;
          b.y += b.vy * k;
          if (b.y + b.r > api.h) { b.y = api.h - b.r; b.vy *= -e; b.vx *= 0.98; }
          if (b.y - b.r < 0) { b.y = b.r; b.vy *= -e; }
          if (b.x + b.r > api.w) { b.x = api.w - b.r; b.vx *= -e; }
          if (b.x - b.r < 0) { b.x = b.r; b.vx *= -e; }
        }
        // Pairwise collisions, resolved by pushing apart along the normal.
        for (let i = 0; i < bs.length; i++)
          for (let j = i + 1; j < bs.length; j++) {
            const a = bs[i];
            const b = bs[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            const min = a.r + b.r;
            if (d > 0 && d < min) {
              const nx = dx / d;
              const ny = dy / d;
              const push = (min - d) / 2;
              a.x -= nx * push;
              a.y -= ny * push;
              b.x += nx * push;
              b.y += ny * push;
              const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
              if (rel < 0) {
                const imp = (-(1 + e) * rel) / 2;
                a.vx -= imp * nx;
                a.vy -= imp * ny;
                b.vx += imp * nx;
                b.vy += imp * ny;
              }
            }
          }
        for (const b of bs) {
          const gr = api.ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.1, b.x, b.y, b.r);
          gr.addColorStop(0, hsl(b.hue, 78));
          gr.addColorStop(1, hsl(b.hue, 38));
          api.ctx.fillStyle = gr;
          api.ctx.beginPath();
          api.ctx.arc(b.x, b.y, b.r, 0, TAU);
          api.ctx.fill();
        }
      },
      down(x, y) {
        held = bs.find((b) => Math.hypot(b.x - x, b.y - y) < b.r) ?? null;
        if (!held) {
          bs.push(make(x, y));
          if (bs.length > 120) bs.shift();
        }
      },
      up() {
        held = null;
      },
    };
  },
};

// ── Cloth ───────────────────────────────────────────────────────────────
const cloth: EffectDef = {
  id: "cloth",
  name: "Cloth",
  category: "Physics",
  kind: "2d",
  blurb: "A sheet of verlet cloth pinned at the top. Drag to pull it about; tick 'Tear' and drag hard to rip it.",
  controls: [range("gravity", "Gravity", 0, 1.2, 0.05, 0.45), range("stiffness", "Stiffness", 1, 8, 1, 4), toggle("tear", "Tear", false), range("wind", "Wind", 0, 1, 0.05, 0.15)],
  create(api) {
    type Pt = { x: number; y: number; px: number; py: number; pin: boolean };
    type St = { a: Pt; b: Pt; len: number };
    let pts: Pt[] = [];
    let sts: St[] = [];
    let t = 0;
    const build = () => {
      const cols = api.lite ? 22 : 34;
      const rows = api.lite ? 14 : 22;
      const sp = Math.min((api.w * 0.7) / cols, (api.h * 0.7) / rows);
      const ox = (api.w - sp * (cols - 1)) / 2;
      pts = [];
      sts = [];
      for (let y = 0; y < rows; y++)
        for (let x = 0; x < cols; x++) {
          const p = { x: ox + x * sp, y: 30 + y * sp, px: ox + x * sp, py: 30 + y * sp, pin: y === 0 && x % 3 === 0 };
          pts.push(p);
          if (x > 0) sts.push({ a: pts[pts.length - 2], b: p, len: sp });
          if (y > 0) sts.push({ a: pts[pts.length - 1 - cols], b: p, len: sp });
        }
    };
    build();
    return {
      resize: build,
      frame(dt) {
        t += dt;
        const g = num(api.params, "gravity");
        const wind = num(api.params, "wind") * (0.5 + 0.5 * Math.sin(t * 1.3));
        for (const p of pts) {
          if (p.pin) continue;
          const vx = (p.x - p.px) * 0.99;
          const vy = (p.y - p.py) * 0.99;
          p.px = p.x;
          p.py = p.y;
          p.x += vx + wind * 0.3;
          p.y += vy + g;
          if (api.pointer.down) {
            const dx = api.pointer.x - api.pointer.px;
            const dy = api.pointer.y - api.pointer.py;
            if (Math.hypot(p.x - api.pointer.x, p.y - api.pointer.y) < 40) {
              p.px = p.x - dx;
              p.py = p.y - dy;
            }
          }
          p.y = Math.min(p.y, api.h - 2);
        }
        for (let it = 0; it < num(api.params, "stiffness"); it++)
          for (let i = sts.length - 1; i >= 0; i--) {
            const s = sts[i];
            const dx = s.b.x - s.a.x;
            const dy = s.b.y - s.a.y;
            const d = Math.hypot(dx, dy) || 1;
            if (api.params.tear && d > s.len * 3.2) {
              sts.splice(i, 1);
              continue;
            }
            const diff = (d - s.len) / d / 2;
            if (!s.a.pin) { s.a.x += dx * diff; s.a.y += dy * diff; }
            if (!s.b.pin) { s.b.x -= dx * diff; s.b.y -= dy * diff; }
          }
        clear(api, "#0a0a12");
        api.ctx.strokeStyle = "rgba(200,180,255,0.55)";
        api.ctx.lineWidth = 1;
        api.ctx.beginPath();
        for (const s of sts) {
          api.ctx.moveTo(s.a.x, s.a.y);
          api.ctx.lineTo(s.b.x, s.b.y);
        }
        api.ctx.stroke();
      },
      down() {
        if (!sts.length) build();
      },
    };
  },
};

// ── Rope ────────────────────────────────────────────────────────────────
const rope: EffectDef = {
  id: "rope",
  name: "Rope",
  category: "Physics",
  kind: "2d",
  blurb: "A rope hanging from the pointer, swinging with momentum. Several ropes give a beaded-curtain feel.",
  controls: [range("ropes", "Ropes", 1, 9, 1, 5), range("segments", "Length", 8, 50, 1, 26), range("gravity", "Gravity", 0.05, 1, 0.05, 0.4), palette("brand")],
  create(api) {
    const ropes = Array.from({ length: 9 }, () => Array.from({ length: 50 }, () => ({ x: api.w / 2, y: api.h / 3, px: api.w / 2, py: api.h / 3 })));
    let t = 0;
    return {
      frame(dt) {
        t += dt;
        const n = num(api.params, "ropes");
        const segs = num(api.params, "segments");
        const g = num(api.params, "gravity");
        const seg = (api.h * 0.6) / segs;
        clear(api, "#090910");
        for (let r = 0; r < n; r++) {
          const pts = ropes[r];
          const off = (r - (n - 1) / 2) * 22;
          const ax = (api.pointer.inside ? api.pointer.x : api.w / 2 + Math.sin(t) * api.w * 0.25) + off;
          const ay = api.pointer.inside ? api.pointer.y : api.h * 0.2;
          pts[0].x = ax;
          pts[0].y = ay;
          for (let i = 1; i < segs; i++) {
            const p = pts[i];
            const vx = (p.x - p.px) * 0.985;
            const vy = (p.y - p.py) * 0.985;
            p.px = p.x;
            p.py = p.y;
            p.x += vx;
            p.y += vy + g;
          }
          for (let it = 0; it < 6; it++)
            for (let i = 1; i < segs; i++) {
              const a = pts[i - 1];
              const b = pts[i];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const d = Math.hypot(dx, dy) || 1;
              const diff = (d - seg) / d;
              if (i === 1) { b.x -= dx * diff; b.y -= dy * diff; }
              else { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
            }
          const hue = hueFor(String(api.params.palette), r / 9);
          api.ctx.strokeStyle = hsl(hue, 60, 0.8);
          api.ctx.lineWidth = 2;
          api.ctx.beginPath();
          api.ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < segs; i++) api.ctx.lineTo(pts[i].x, pts[i].y);
          api.ctx.stroke();
          api.ctx.fillStyle = hsl(hue, 70);
          api.ctx.beginPath();
          api.ctx.arc(pts[segs - 1].x, pts[segs - 1].y, 6, 0, TAU);
          api.ctx.fill();
        }
      },
    };
  },
};

// ── Jelly grid ──────────────────────────────────────────────────────────
const jelly: EffectDef = {
  id: "jelly",
  name: "Jelly grid",
  category: "Physics",
  kind: "2d",
  blurb: "A grid of points on springs. The pointer dents it and it wobbles back like jelly.",
  controls: [range("spacing", "Spacing", 14, 60, 2, 28), range("force", "Push", 0.2, 4, 0.1, 1.5), range("wobble", "Wobble", 0.7, 0.98, 0.01, 0.9), palette("ice")],
  create(api) {
    type N = { hx: number; hy: number; x: number; y: number; vx: number; vy: number };
    let nodes: N[] = [];
    let cols = 0;
    let built = 0;
    const build = () => {
      const s = num(api.params, "spacing");
      built = s;
      cols = Math.ceil(api.w / s) + 1;
      const rows = Math.ceil(api.h / s) + 1;
      nodes = [];
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) nodes.push({ hx: x * s, hy: y * s, x: x * s, y: y * s, vx: 0, vy: 0 });
    };
    build();
    return {
      resize: build,
      frame(dt) {
        if (num(api.params, "spacing") !== built) build();
        const k = dt * 60;
        const f = num(api.params, "force");
        const damp = num(api.params, "wobble");
        const mvx = api.pointer.x - api.pointer.px;
        const mvy = api.pointer.y - api.pointer.py;
        for (const n of nodes) {
          const dx = n.x - api.pointer.x;
          const dy = n.y - api.pointer.y;
          const d = Math.hypot(dx, dy);
          if (api.pointer.inside && d < 110) {
            const s = (1 - d / 110) * f;
            n.vx += (dx / (d || 1)) * s + mvx * 0.05 * s;
            n.vy += (dy / (d || 1)) * s + mvy * 0.05 * s;
          }
          n.vx = (n.vx + (n.hx - n.x) * 0.08) * damp;
          n.vy = (n.vy + (n.hy - n.y) * 0.08) * damp;
          n.x += n.vx * k;
          n.y += n.vy * k;
        }
        clear(api, "#07090f");
        api.ctx.lineWidth = 1;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const off = Math.min(1, Math.hypot(n.x - n.hx, n.y - n.hy) / 30);
          api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), off), 55 + off * 20, 0.25 + off * 0.6);
          api.ctx.beginPath();
          if ((i + 1) % cols) {
            api.ctx.moveTo(n.x, n.y);
            api.ctx.lineTo(nodes[i + 1].x, nodes[i + 1].y);
          }
          if (nodes[i + cols]) {
            api.ctx.moveTo(n.x, n.y);
            api.ctx.lineTo(nodes[i + cols].x, nodes[i + cols].y);
          }
          api.ctx.stroke();
        }
      },
    };
  },
};

// ── Ripple pond ─────────────────────────────────────────────────────────
const pond: EffectDef = {
  id: "pond",
  name: "Ripple pond",
  category: "Physics",
  kind: "2d",
  blurb: "A real wave equation on a water surface. Drag to make ripples; they spread, reflect and interfere.",
  controls: [range("damping", "Calm", 0.9, 0.995, 0.001, 0.975), toggle("rain", "Raindrops", true), { key: "tint", label: "Water", type: "choice", options: ["lagoon", "night", "gold"], value: "lagoon" }],
  create(api) {
    let cols = 0;
    let rows = 0;
    let a = new Float32Array(0);
    let b = new Float32Array(0);
    let img: ImageData | null = null;
    const off = document.createElement("canvas");
    const cell = api.lite ? 5 : 3;
    const build = () => {
      cols = Math.max(2, Math.floor(api.w / cell));
      rows = Math.max(2, Math.floor(api.h / cell));
      a = new Float32Array(cols * rows);
      b = new Float32Array(cols * rows);
      off.width = cols;
      off.height = rows;
      img = off.getContext("2d")!.createImageData(cols, rows);
    };
    build();
    const drop = (x: number, y: number, s = 400) => {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const X = cx + i;
          const Y = cy + j;
          if (X > 0 && Y > 0 && X < cols - 1 && Y < rows - 1) a[Y * cols + X] = s;
        }
    };
    return {
      resize: build,
      frame() {
        if (api.params.rain && Math.random() < 0.06) drop(rand(api.w), rand(api.h), 250);
        if (api.pointer.down || (api.pointer.inside && Math.hypot(api.pointer.x - api.pointer.px, api.pointer.y - api.pointer.py) > 2)) drop(api.pointer.x, api.pointer.y, api.pointer.down ? 500 : 160);
        const damp = num(api.params, "damping");
        for (let y = 1; y < rows - 1; y++)
          for (let x = 1; x < cols - 1; x++) {
            const i = y * cols + x;
            b[i] = ((a[i - 1] + a[i + 1] + a[i - cols] + a[i + cols]) / 2 - b[i]) * damp;
          }
        [a, b] = [b, a];
        const tint = String(api.params.tint);
        const base = tint === "night" ? [10, 20, 45] : tint === "gold" ? [60, 40, 10] : [10, 70, 90];
        const hi = tint === "night" ? [140, 170, 255] : tint === "gold" ? [255, 220, 140] : [170, 245, 240];
        const d = img!.data;
        for (let y = 1; y < rows - 1; y++)
          for (let x = 1; x < cols - 1; x++) {
            const i = y * cols + x;
            const shade = clamp((a[i - 1] - a[i + 1] + a[i - cols] - a[i + cols]) / 60, -1, 1);
            const l = shade > 0 ? shade : 0;
            const o = i * 4;
            d[o] = base[0] + (hi[0] - base[0]) * l + shade * 20;
            d[o + 1] = base[1] + (hi[1] - base[1]) * l + shade * 20;
            d[o + 2] = base[2] + (hi[2] - base[2]) * l + shade * 20;
            d[o + 3] = 255;
          }
        off.getContext("2d")!.putImageData(img!, 0, 0);
        api.ctx.imageSmoothingEnabled = true;
        api.ctx.drawImage(off, 0, 0, api.w, api.h);
      },
      down(x, y) {
        drop(x, y, 900);
      },
    };
  },
};

// ── Falling sand ────────────────────────────────────────────────────────
const sand: EffectDef = {
  id: "sand",
  name: "Falling sand",
  category: "Physics",
  kind: "2d",
  blurb: "A falling-sand toy: hold the pointer down to pour. Grains pile up and slide like real sand.",
  controls: [palette("fire"), range("brush", "Brush size", 1, 10, 1, 4), toggle("faucet", "Pour on its own", true)],
  create(api) {
    const cell = api.lite ? 5 : 4;
    let cols = 0;
    let rows = 0;
    let grid = new Uint16Array(0);
    let t = 0;
    const off = document.createElement("canvas");
    let img: ImageData | null = null;
    const build = () => {
      cols = Math.max(2, Math.floor(api.w / cell));
      rows = Math.max(2, Math.floor(api.h / cell));
      grid = new Uint16Array(cols * rows);
      off.width = cols;
      off.height = rows;
      img = off.getContext("2d")!.createImageData(cols, rows);
    };
    build();
    const pour = (x: number, y: number) => {
      const r = num(api.params, "brush");
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      // 0 means an empty cell, so hues are stored +1; mono (-1) is stored as white.
      const h = hueFor(String(api.params.palette), (t * 0.1) % 1);
      const hue = h < 0 ? 362 : Math.floor(h) + 1;
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          const X = cx + i;
          const Y = cy + j;
          if (X >= 0 && Y >= 0 && X < cols && Y < rows && Math.random() < 0.5 && !grid[Y * cols + X]) grid[Y * cols + X] = hue;
        }
    };
    return {
      resize: build,
      frame(dt) {
        t += dt;
        if (api.pointer.down) pour(api.pointer.x, api.pointer.y);
        if (api.params.faucet) pour(api.w * (0.5 + Math.sin(t * 0.5) * 0.3), 10);
        for (let y = rows - 2; y >= 0; y--) {
          const ltr = Math.random() < 0.5;
          for (let n = 0; n < cols; n++) {
            const x = ltr ? n : cols - 1 - n;
            const i = y * cols + x;
            if (!grid[i]) continue;
            const below = i + cols;
            if (!grid[below]) { grid[below] = grid[i]; grid[i] = 0; continue; }
            const dir = Math.random() < 0.5 ? -1 : 1;
            for (const d of [dir, -dir]) {
              const nx = x + d;
              if (nx >= 0 && nx < cols && !grid[below + d]) { grid[below + d] = grid[i]; grid[i] = 0; break; }
            }
          }
        }
        const d = img!.data;
        for (let i = 0; i < grid.length; i++) {
          const o = i * 4;
          const v = grid[i];
          if (!v) { d[o] = 10; d[o + 1] = 9; d[o + 2] = 14; d[o + 3] = 255; continue; }
          const hue = v - 1;
          const [r, g, b] = hue > 360 ? [230, 225, 215] : hslToRgb(hue / 360, 0.75, 0.55 + ((i * 7) % 10) / 100);
          d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
        }
        off.getContext("2d")!.putImageData(img!, 0, 0);
        api.ctx.imageSmoothingEnabled = false;
        api.ctx.drawImage(off, 0, 0, cols * cell, rows * cell);
      },
      down(x, y) {
        pour(x, y);
      },
    };
  },
};

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [f(0), f(8), f(4)];
}

// ── Orbits ──────────────────────────────────────────────────────────────
const orbits: EffectDef = {
  id: "orbits",
  name: "Gravity sandbox",
  category: "Physics",
  kind: "2d",
  blurb: "A sun with planets in Newtonian orbit. Drag from a point and let go to launch a planet; the drag sets its speed.",
  controls: [range("mass", "Sun mass", 200, 4000, 100, 1600), toggle("trails", "Orbit trails", true), range("start", "Starting planets", 0, 12, 1, 5)],
  create(api) {
    type Pl = { x: number; y: number; vx: number; vy: number; r: number; hue: number };
    let pls: Pl[] = [];
    let aim: { x: number; y: number } | null = null;
    const seed = () => {
      pls = [];
      const M = num(api.params, "mass");
      for (let i = 0; i < num(api.params, "start"); i++) {
        const d = rand(60, Math.min(api.w, api.h) * 0.45);
        const a = rand(TAU);
        const v = Math.sqrt(M / d);
        pls.push({ x: api.w / 2 + Math.cos(a) * d, y: api.h / 2 + Math.sin(a) * d, vx: -Math.sin(a) * v, vy: Math.cos(a) * v, r: rand(3, 7), hue: rand(360) });
      }
    };
    seed();
    return {
      frame(dt) {
        const steps = 3;
        const k = Math.min(dt * 60, 2) / steps;
        const M = num(api.params, "mass");
        const cx = api.w / 2;
        const cy = api.h / 2;
        for (let s = 0; s < steps; s++)
          for (const p of pls) {
            const dx = cx - p.x;
            const dy = cy - p.y;
            const d2 = Math.max(dx * dx + dy * dy, 300);
            const d = Math.sqrt(d2);
            const a = M / d2;
            p.vx += (dx / d) * a * k;
            p.vy += (dy / d) * a * k;
            p.x += p.vx * k;
            p.y += p.vy * k;
          }
        pls = pls.filter((p) => Math.hypot(p.x - cx, p.y - cy) > 16 && Math.abs(p.x - cx) < api.w * 3 && Math.abs(p.y - cy) < api.h * 3);
        if (api.params.trails) fade(api, 0.06, "4,4,10");
        else clear(api, "#04040a");
        const g = api.ctx.createRadialGradient(cx, cy, 0, cx, cy, 30);
        g.addColorStop(0, "rgba(255,240,200,1)");
        g.addColorStop(1, "rgba(255,160,60,0)");
        api.ctx.fillStyle = g;
        api.ctx.beginPath();
        api.ctx.arc(cx, cy, 30, 0, TAU);
        api.ctx.fill();
        for (const p of pls) {
          api.ctx.fillStyle = hsl(p.hue, 65);
          api.ctx.beginPath();
          api.ctx.arc(p.x, p.y, p.r, 0, TAU);
          api.ctx.fill();
        }
        if (aim && api.pointer.down) {
          api.ctx.strokeStyle = "rgba(255,255,255,0.6)";
          api.ctx.setLineDash([4, 4]);
          api.ctx.beginPath();
          api.ctx.moveTo(aim.x, aim.y);
          api.ctx.lineTo(api.pointer.x, api.pointer.y);
          api.ctx.stroke();
          api.ctx.setLineDash([]);
        }
      },
      down(x, y) {
        aim = { x, y };
      },
      up() {
        if (!aim) return;
        pls.push({ x: aim.x, y: aim.y, vx: (api.pointer.x - aim.x) * 0.04, vy: (api.pointer.y - aim.y) * 0.04, r: rand(3, 7), hue: rand(360) });
        if (pls.length > 60) pls.shift();
        aim = null;
      },
    };
  },
};

// ── Boids ───────────────────────────────────────────────────────────────
const boids: EffectDef = {
  id: "boids",
  name: "Flocking birds",
  category: "Physics",
  kind: "2d",
  blurb: "Boids: each bird follows three rules, keep apart, line up, stay together, and a flock appears. The pointer is a hawk.",
  controls: [range("count", "Birds", 20, 500, 10, 180), range("cohesion", "Stay together", 0, 3, 0.1, 1), range("align", "Line up", 0, 3, 0.1, 1), range("separate", "Keep apart", 0, 3, 0.1, 1.2)],
  create(api) {
    const bs = Array.from({ length: 500 }, () => ({ x: rand(api.w), y: rand(api.h), vx: rand(-2, 2), vy: rand(-2, 2) }));
    return {
      frame(dt) {
        const k = dt * 60;
        const n = Math.round(num(api.params, "count") * (api.lite ? 0.5 : 1));
        const co = num(api.params, "cohesion");
        const al = num(api.params, "align");
        const se = num(api.params, "separate");
        // A coarse grid keeps neighbour lookups cheap.
        const cell = 60;
        const grid = new Map<number, number[]>();
        for (let i = 0; i < n; i++) {
          const key = Math.floor(bs[i].x / cell) * 1000 + Math.floor(bs[i].y / cell);
          (grid.get(key) ?? grid.set(key, []).get(key)!).push(i);
        }
        for (let i = 0; i < n; i++) {
          const b = bs[i];
          let cx = 0, cy = 0, ax = 0, ay = 0, sx = 0, sy = 0, c = 0;
          const gx = Math.floor(b.x / cell);
          const gy = Math.floor(b.y / cell);
          for (let ox = -1; ox <= 1; ox++)
            for (let oy = -1; oy <= 1; oy++)
              for (const j of grid.get((gx + ox) * 1000 + gy + oy) ?? []) {
                if (j === i) continue;
                const o = bs[j];
                const dx = o.x - b.x;
                const dy = o.y - b.y;
                const d = Math.hypot(dx, dy);
                if (d > 55) continue;
                cx += o.x; cy += o.y; ax += o.vx; ay += o.vy; c++;
                if (d < 20) { sx -= dx / (d || 1); sy -= dy / (d || 1); }
              }
          if (c) {
            b.vx += ((cx / c - b.x) * 0.002 * co + (ax / c - b.vx) * 0.05 * al) * k;
            b.vy += ((cy / c - b.y) * 0.002 * co + (ay / c - b.vy) * 0.05 * al) * k;
          }
          b.vx += sx * 0.08 * se * k;
          b.vy += sy * 0.08 * se * k;
          const hx = b.x - api.pointer.x;
          const hy = b.y - api.pointer.y;
          const hd = Math.hypot(hx, hy);
          if (api.pointer.inside && hd < 120) { b.vx += (hx / hd) * 0.6 * k; b.vy += (hy / hd) * 0.6 * k; }
          const sp = Math.hypot(b.vx, b.vy) || 1;
          const lim = clamp(sp, 1.5, 4);
          b.vx = (b.vx / sp) * lim;
          b.vy = (b.vy / sp) * lim;
          b.x = (b.x + b.vx * k + api.w) % api.w;
          b.y = (b.y + b.vy * k + api.h) % api.h;
        }
        fade(api, 0.35, "8,12,20");
        api.ctx.fillStyle = "rgba(220,235,255,0.9)";
        for (let i = 0; i < n; i++) {
          const b = bs[i];
          const a = Math.atan2(b.vy, b.vx);
          api.ctx.beginPath();
          api.ctx.moveTo(b.x + Math.cos(a) * 7, b.y + Math.sin(a) * 7);
          api.ctx.lineTo(b.x + Math.cos(a + 2.5) * 4, b.y + Math.sin(a + 2.5) * 4);
          api.ctx.lineTo(b.x + Math.cos(a - 2.5) * 4, b.y + Math.sin(a - 2.5) * 4);
          api.ctx.fill();
        }
      },
    };
  },
};

// ── Magnetic filings ────────────────────────────────────────────────────
const filings: EffectDef = {
  id: "filings",
  name: "Iron filings",
  category: "Physics",
  kind: "2d",
  blurb: "Filings line up along a magnetic field from two poles. The pointer is a third magnet; click to flip its polarity.",
  controls: [range("spacing", "Density", 10, 40, 1, 18), range("strength", "Magnet strength", 0.2, 3, 0.1, 1.2), toggle("poles", "Fixed poles", true)],
  create(api) {
    let sign = 1;
    return {
      frame() {
        const s = num(api.params, "spacing");
        clear(api, "#e9e4d8");
        api.ctx.strokeStyle = "rgba(40,36,30,0.75)";
        api.ctx.lineWidth = 1.2;
        const poles: [number, number, number][] = [];
        if (api.params.poles) poles.push([api.w * 0.3, api.h * 0.5, 1], [api.w * 0.7, api.h * 0.5, -1]);
        if (api.pointer.inside) poles.push([api.pointer.x, api.pointer.y, sign * num(api.params, "strength")]);
        api.ctx.beginPath();
        for (let y = s / 2; y < api.h; y += s)
          for (let x = s / 2; x < api.w; x += s) {
            let fx = 0;
            let fy = 0;
            for (const [px, py, q] of poles) {
              const dx = x - px;
              const dy = y - py;
              const d2 = dx * dx + dy * dy + 50;
              fx += (q * dx) / d2;
              fy += (q * dy) / d2;
            }
            const m = Math.hypot(fx, fy) || 1;
            const len = s * 0.4;
            api.ctx.moveTo(x - (fx / m) * len, y - (fy / m) * len);
            api.ctx.lineTo(x + (fx / m) * len, y + (fy / m) * len);
          }
        api.ctx.stroke();
        for (const [px, py, q] of poles) {
          api.ctx.fillStyle = q > 0 ? "#c0392b" : "#2c5ea8";
          api.ctx.beginPath();
          api.ctx.arc(px, py, 9, 0, TAU);
          api.ctx.fill();
        }
      },
      down() {
        sign = -sign;
      },
    };
  },
};

// ── Lightning ───────────────────────────────────────────────────────────
const lightning: EffectDef = {
  id: "lightning",
  name: "Lightning",
  category: "Physics",
  kind: "2d",
  blurb: "Branching bolts strike from the sky. Click to call one down where you point.",
  controls: [range("rate", "Strikes", 0, 3, 0.1, 0.6), range("branches", "Branching", 0, 0.4, 0.02, 0.18), { key: "tint", label: "Colour", type: "choice", options: ["white", "violet", "cyan"], value: "violet" }],
  create(api) {
    let bolts: { segs: [number, number, number, number, number][]; life: number }[] = [];
    let flash = 0;
    let timer = 0;
    const strike = (tx: number, ty: number) => {
      const segs: [number, number, number, number, number][] = [];
      const grow = (x: number, y: number, ex: number, ey: number, w: number, depth: number) => {
        let cx = x;
        let cy = y;
        const steps = 14;
        for (let i = 1; i <= steps; i++) {
          const nx = x + ((ex - x) * i) / steps + rand(-1, 1) * 30 * (1 - i / steps);
          const ny = y + ((ey - y) * i) / steps;
          segs.push([cx, cy, nx, ny, w]);
          if (depth < 2 && Math.random() < num(api.params, "branches")) grow(nx, ny, nx + rand(-160, 160), ny + rand(60, 220), w * 0.5, depth + 1);
          cx = nx;
          cy = ny;
        }
      };
      grow(tx + rand(-120, 120), -10, tx, ty, 3, 0);
      bolts.push({ segs, life: 0 });
      flash = 1;
    };
    return {
      frame(dt) {
        const k = dt * 60;
        timer += dt * num(api.params, "rate");
        if (timer > 1) {
          timer = 0;
          strike(rand(api.w * 0.1, api.w * 0.9), api.h);
        }
        flash *= 0.85;
        clear(api, `rgb(${8 + flash * 60},${8 + flash * 55},${18 + flash * 80})`);
        const tint = String(api.params.tint);
        const col = tint === "cyan" ? "150,240,255" : tint === "violet" ? "205,170,255" : "245,245,255";
        bolts = bolts.filter((b) => (b.life += k) < 18);
        api.ctx.lineCap = "round";
        for (const b of bolts) {
          const a = 1 - b.life / 18;
          for (const pass of [6, 1]) {
            api.ctx.strokeStyle = `rgba(${col},${pass === 6 ? a * 0.25 : a})`;
            for (const [x1, y1, x2, y2, w] of b.segs) {
              api.ctx.lineWidth = w * pass;
              api.ctx.beginPath();
              api.ctx.moveTo(x1, y1);
              api.ctx.lineTo(x2, y2);
              api.ctx.stroke();
            }
          }
        }
      },
      down(x, y) {
        strike(x, y);
      },
    };
  },
};

// ── Pendulum wave ───────────────────────────────────────────────────────
const pendulumWave: EffectDef = {
  id: "pendulum-wave",
  name: "Pendulum wave",
  category: "Physics",
  kind: "2d",
  blurb: "A row of pendulums with slightly different lengths. They drift in and out of step, making snakes, waves and chaos.",
  controls: [palette(), range("count", "Pendulums", 6, 40, 1, 20), range("speed", "Speed", 0.2, 3, 0.1, 1), range("swing", "Swing", 0.1, 0.9, 0.05, 0.5)],
  create(api) {
    let t = 0;
    return {
      frame(dt) {
        t += dt * num(api.params, "speed");
        clear(api, "#08080e");
        const n = num(api.params, "count");
        const top = api.h * 0.08;
        api.ctx.strokeStyle = "rgba(255,255,255,0.25)";
        api.ctx.beginPath();
        api.ctx.moveTo(api.w * 0.1, top);
        api.ctx.lineTo(api.w * 0.9, top);
        api.ctx.stroke();
        for (let i = 0; i < n; i++) {
          // 51 + i oscillations per 60 seconds is the classic setup.
          const freq = (51 + i) / 60;
          const L = api.h * 0.8 * Math.pow(51 / (51 + i), 2);
          const a = num(api.params, "swing") * Math.cos(TAU * freq * t);
          const ax = api.w * 0.1 + ((i + 0.5) / n) * api.w * 0.8;
          const x = ax + Math.sin(a) * L * 0.5;
          const y = top + Math.cos(a) * L;
          api.ctx.strokeStyle = "rgba(255,255,255,0.2)";
          api.ctx.beginPath();
          api.ctx.moveTo(ax, top);
          api.ctx.lineTo(x, y);
          api.ctx.stroke();
          api.ctx.fillStyle = hsl(hueFor(String(api.params.palette), i / n), 62);
          api.ctx.beginPath();
          api.ctx.arc(x, y, 8, 0, TAU);
          api.ctx.fill();
        }
      },
    };
  },
};

// ── Double pendulum ─────────────────────────────────────────────────────
const doublePendulum: EffectDef = {
  id: "double-pendulum",
  name: "Chaos pendulum",
  category: "Physics",
  kind: "2d",
  blurb: "Double pendulums: tiny differences at the start grow into wildly different paths. Each one draws its trail.",
  controls: [palette(), range("count", "Pendulums", 1, 12, 1, 5), range("spread", "Starting difference", 0.0001, 0.05, 0.0001, 0.002), range("gravity", "Gravity", 0.2, 2, 0.1, 1)],
  create(api) {
    let ps: { a1: number; a2: number; v1: number; v2: number; px: number; py: number }[] = [];
    let built = "";
    const build = () => {
      built = `${num(api.params, "count")}:${num(api.params, "spread")}`;
      ps = Array.from({ length: num(api.params, "count") }, (_, i) => ({ a1: 2.2 + i * num(api.params, "spread"), a2: 2.6, v1: 0, v2: 0, px: NaN, py: NaN }));
      clear(api, "#07070c");
    };
    build();
    return {
      resize: build,
      frame(dt) {
        if (built !== `${num(api.params, "count")}:${num(api.params, "spread")}`) build();
        const g = num(api.params, "gravity");
        const L = Math.min(api.w, api.h) * 0.22;
        const cx = api.w / 2;
        const cy = api.h * 0.4;
        fade(api, 0.02, "7,7,12");
        const steps = 8;
        const h = (Math.min(dt, 1 / 30) * 3) / steps;
        ps.forEach((p, idx) => {
          for (let s = 0; s < steps; s++) {
            const { a1, a2, v1, v2 } = p;
            const d = a1 - a2;
            const den = 3 - Math.cos(2 * d);
            const acc1 = (-3 * g * Math.sin(a1) - g * Math.sin(a1 - 2 * a2) - 2 * Math.sin(d) * (v2 * v2 + v1 * v1 * Math.cos(d))) / den;
            const acc2 = (2 * Math.sin(d) * (2 * v1 * v1 + 2 * g * Math.cos(a1) + v2 * v2 * Math.cos(d))) / den;
            p.v1 += acc1 * h * 10;
            p.v2 += acc2 * h * 10;
            p.a1 += p.v1 * h;
            p.a2 += p.v2 * h;
          }
          const x1 = cx + Math.sin(p.a1) * L;
          const y1 = cy + Math.cos(p.a1) * L;
          const x2 = x1 + Math.sin(p.a2) * L;
          const y2 = y1 + Math.cos(p.a2) * L;
          const col = hsl(hueFor(String(api.params.palette), idx / Math.max(1, ps.length)), 62, 0.9);
          if (!Number.isNaN(p.px)) {
            api.ctx.strokeStyle = col;
            api.ctx.lineWidth = 1.5;
            api.ctx.beginPath();
            api.ctx.moveTo(p.px, p.py);
            api.ctx.lineTo(x2, y2);
            api.ctx.stroke();
          }
          p.px = x2;
          p.py = y2;
          if (idx === 0) {
            api.ctx.strokeStyle = "rgba(255,255,255,0.08)";
            api.ctx.beginPath();
            api.ctx.moveTo(cx, cy);
            api.ctx.lineTo(x1, y1);
            api.ctx.lineTo(x2, y2);
            api.ctx.stroke();
          }
        });
      },
      down() {
        build();
      },
    };
  },
};

export const PHYSICS_EFFECTS: EffectDef[] = [balls, cloth, rope, jelly, pond, sand, orbits, boids, filings, lightning, pendulumWave, doublePendulum];
