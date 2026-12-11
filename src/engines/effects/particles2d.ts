import { clear, fade, hsl, hueFor, num, palette, rand, range, TAU, toggle, type Api, type EffectDef } from "./core";

const scale = (api: Api, n: number) => Math.max(1, Math.round(n * (api.lite ? 0.45 : 1)));

// ── Fireworks ───────────────────────────────────────────────────────────
const fireworks: EffectDef = {
  id: "fireworks",
  name: "Fireworks",
  category: "Particles",
  kind: "2d",
  blurb: "Rockets climb and burst on their own. Click anywhere to launch one at that spot.",
  controls: [palette(), range("rate", "Launches", 0, 4, 0.1, 1.2), range("power", "Burst size", 2, 12, 0.5, 6), range("gravity", "Gravity", 0, 0.3, 0.01, 0.08)],
  create(api) {
    type R = { x: number; y: number; vx: number; vy: number; ty: number; hue: number };
    type S = { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: number };
    const rockets: R[] = [];
    let sparks: S[] = [];
    let timer = 0;
    const launch = (x = rand(api.w * 0.15, api.w * 0.85), ty = rand(api.h * 0.15, api.h * 0.45)) =>
      rockets.push({ x, y: api.h, vx: rand(-1, 1), vy: -Math.sqrt(2 * 0.08 * (api.h - ty)), ty, hue: hueFor(String(api.params.palette)) });
    const burst = (r: R) => {
      const n = scale(api, 140);
      const p = num(api.params, "power");
      for (let i = 0; i < n; i++) {
        const a = rand(TAU);
        const s = rand(0.2, 1) * p;
        sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: rand(50, 90), hue: r.hue < 0 ? -1 : r.hue + rand(-20, 20) });
      }
    };
    return {
      frame(dt) {
        const k = dt * 60;
        const g = num(api.params, "gravity");
        timer += dt * num(api.params, "rate");
        if (timer > 1) {
          timer = 0;
          launch();
        }
        fade(api, 0.18);
        api.ctx.globalCompositeOperation = "lighter";
        for (let i = rockets.length - 1; i >= 0; i--) {
          const r = rockets[i];
          r.x += r.vx * k;
          r.y += r.vy * k;
          r.vy += 0.08 * k;
          api.ctx.fillStyle = hsl(r.hue, 75);
          api.ctx.fillRect(r.x - 1, r.y - 3, 2, 6);
          if (r.vy >= 0 || r.y <= r.ty) {
            burst(r);
            rockets.splice(i, 1);
          }
        }
        sparks = sparks.filter((s) => (s.life += k) < s.max);
        for (const s of sparks) {
          s.vx *= 0.97;
          s.vy = s.vy * 0.97 + g * k;
          s.x += s.vx * k;
          s.y += s.vy * k;
          api.ctx.fillStyle = hsl(s.hue, 65, 1 - s.life / s.max);
          api.ctx.fillRect(s.x, s.y, 2, 2);
        }
      },
      down(x, y) {
        rockets.push({ x, y: api.h, vx: 0, vy: -Math.sqrt(2 * 0.08 * (api.h - y)) * 1.02, ty: y, hue: hueFor(String(api.params.palette)) });
      },
    };
  },
};

// ── Rain ────────────────────────────────────────────────────────────────
const rain: EffectDef = {
  id: "rain",
  name: "Rain",
  category: "Particles",
  kind: "2d",
  blurb: "Rain with splashes. Move left or right to turn the wind.",
  controls: [range("count", "Drops", 100, 1500, 50, 600), range("speed", "Speed", 4, 30, 1, 16), toggle("splash", "Splashes", true)],
  create(api) {
    const drops = Array.from({ length: 1500 }, () => ({ x: rand(api.w), y: rand(api.h), z: rand(0.4, 1) }));
    let splashes: { x: number; y: number; vx: number; vy: number; life: number }[] = [];
    let wind = 0;
    return {
      frame(dt) {
        const k = dt * 60;
        const n = scale(api, num(api.params, "count"));
        const sp = num(api.params, "speed");
        const target = api.pointer.inside ? (api.pointer.x / api.w - 0.5) * 12 : 0;
        wind += (target - wind) * 0.05;
        clear(api, "#070a12");
        api.ctx.strokeStyle = "rgba(170,195,230,0.55)";
        api.ctx.lineWidth = 1;
        api.ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const d = drops[i];
          d.y += sp * d.z * k;
          d.x += wind * d.z * k;
          if (d.y > api.h) {
            if (api.params.splash && Math.random() < 0.5)
              for (let j = 0; j < 3; j++) splashes.push({ x: d.x, y: api.h - 2, vx: rand(-1.5, 1.5), vy: rand(-3, -1), life: 0 });
            d.y = rand(-50, 0);
            d.x = rand(-api.w * 0.2, api.w * 1.2);
          }
          api.ctx.moveTo(d.x, d.y);
          api.ctx.lineTo(d.x - wind * d.z * 1.5, d.y - sp * d.z * 1.2);
        }
        api.ctx.stroke();
        splashes = splashes.filter((s) => (s.life += k) < 22);
        api.ctx.fillStyle = "rgba(190,210,240,0.7)";
        for (const s of splashes) {
          s.vy += 0.25 * k;
          s.x += s.vx * k;
          s.y += s.vy * k;
          api.ctx.fillRect(s.x, s.y, 1.5, 1.5);
        }
      },
    };
  },
};

// ── Snow ────────────────────────────────────────────────────────────────
const snow: EffectDef = {
  id: "snow",
  name: "Snowfall",
  category: "Particles",
  kind: "2d",
  blurb: "Soft snow that sways as it falls. The pointer blows it aside.",
  controls: [range("count", "Flakes", 50, 1200, 50, 450), range("speed", "Fall speed", 0.2, 3, 0.1, 1), range("size", "Flake size", 0.5, 4, 0.1, 1.8)],
  create(api) {
    const flakes = Array.from({ length: 1200 }, () => ({ x: rand(api.w), y: rand(api.h), r: rand(0.5, 1.6), ph: rand(TAU), vx: 0 }));
    return {
      frame(dt) {
        const k = dt * 60;
        const n = scale(api, num(api.params, "count"));
        const sp = num(api.params, "speed");
        const size = num(api.params, "size");
        clear(api, "#0a0e18");
        api.ctx.fillStyle = "rgba(240,245,255,0.85)";
        for (let i = 0; i < n; i++) {
          const f = flakes[i];
          f.ph += 0.02 * k;
          const dx = f.x - api.pointer.x;
          const dy = f.y - api.pointer.y;
          const d = Math.hypot(dx, dy);
          if (api.pointer.inside && d < 120) f.vx += (dx / (d || 1)) * 0.4;
          f.vx *= 0.95;
          f.x += (Math.sin(f.ph) * 0.4 + f.vx) * k;
          f.y += sp * f.r * k;
          if (f.y > api.h + 5) {
            f.y = -5;
            f.x = rand(api.w);
          }
          if (f.x < -5) f.x = api.w + 5;
          if (f.x > api.w + 5) f.x = -5;
          api.ctx.beginPath();
          api.ctx.arc(f.x, f.y, f.r * size, 0, TAU);
          api.ctx.fill();
        }
      },
    };
  },
};

// ── Bubbles ─────────────────────────────────────────────────────────────
const bubbles: EffectDef = {
  id: "bubbles",
  name: "Bubbles",
  category: "Particles",
  kind: "2d",
  blurb: "Wobbling soap bubbles drift up. Click or touch one to pop it.",
  controls: [range("count", "Bubbles", 5, 80, 1, 30), range("speed", "Rise speed", 0.2, 3, 0.1, 0.8), toggle("rainbow", "Iridescent film", true)],
  create(api) {
    type B = { x: number; y: number; r: number; ph: number };
    const make = (y = api.h + rand(20, 200)): B => ({ x: rand(api.w), y, r: rand(10, 42), ph: rand(TAU) });
    let bs: B[] = Array.from({ length: 80 }, () => make(rand(api.h)));
    let pops: { x: number; y: number; r: number; life: number }[] = [];
    let t = 0;
    return {
      frame(dt) {
        const k = dt * 60;
        t += dt;
        clear(api, "#061018");
        const n = scale(api, num(api.params, "count"));
        for (let i = 0; i < n; i++) {
          const b = bs[i];
          b.y -= num(api.params, "speed") * (1.2 - b.r / 60) * k;
          b.x += Math.sin(t * 1.3 + b.ph) * 0.4 * k;
          if (b.y < -b.r) bs[i] = make();
          const g = api.ctx.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.1, b.x, b.y, b.r);
          const h = (t * 40 + b.ph * 60) % 360;
          g.addColorStop(0, "rgba(255,255,255,0.05)");
          g.addColorStop(0.8, api.params.rainbow ? `hsla(${h},90%,70%,0.18)` : "rgba(200,230,255,0.12)");
          g.addColorStop(1, api.params.rainbow ? `hsla(${(h + 90) % 360},90%,75%,0.55)` : "rgba(220,240,255,0.5)");
          api.ctx.fillStyle = g;
          api.ctx.beginPath();
          api.ctx.arc(b.x, b.y, b.r, 0, TAU);
          api.ctx.fill();
          api.ctx.fillStyle = "rgba(255,255,255,0.7)";
          api.ctx.beginPath();
          api.ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.12, 0, TAU);
          api.ctx.fill();
        }
        pops = pops.filter((p) => (p.life += k) < 14);
        api.ctx.strokeStyle = "rgba(220,240,255,0.7)";
        for (const p of pops) {
          api.ctx.lineWidth = 2 * (1 - p.life / 14);
          for (let j = 0; j < 8; j++) {
            const a = (j / 8) * TAU;
            const r1 = p.r * (1 + p.life / 10);
            api.ctx.beginPath();
            api.ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1);
            api.ctx.lineTo(p.x + Math.cos(a) * (r1 + 5), p.y + Math.sin(a) * (r1 + 5));
            api.ctx.stroke();
          }
        }
      },
      down(x, y) {
        bs = bs.map((b, i) => {
          if (i < 80 && Math.hypot(b.x - x, b.y - y) < b.r) {
            pops.push({ x: b.x, y: b.y, r: b.r, life: 0 });
            return make();
          }
          return b;
        });
      },
    };
  },
};

// ── Fireflies ───────────────────────────────────────────────────────────
const fireflies: EffectDef = {
  id: "fireflies",
  name: "Fireflies",
  category: "Particles",
  kind: "2d",
  blurb: "Fireflies blinking in the dark. They drift toward the pointer when it is still.",
  controls: [range("count", "Fireflies", 10, 300, 10, 90), range("glow", "Glow", 4, 30, 1, 14), range("pull", "Pull to pointer", 0, 1, 0.05, 0.35)],
  create(api) {
    const fs = Array.from({ length: 300 }, () => ({ x: rand(api.w), y: rand(api.h), vx: 0, vy: 0, ph: rand(TAU), sp: rand(0.5, 1.5) }));
    let t = 0;
    return {
      frame(dt) {
        const k = dt * 60;
        t += dt;
        clear(api, "#050a06");
        api.ctx.globalCompositeOperation = "lighter";
        const glow = num(api.params, "glow");
        const pull = num(api.params, "pull");
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const f = fs[i];
          f.vx += (Math.cos(t * 0.7 + f.ph) * 0.03 + (api.pointer.inside ? (api.pointer.x - f.x) * 0.00015 * pull : 0)) * k;
          f.vy += (Math.sin(t * 0.9 + f.ph * 1.3) * 0.03 + (api.pointer.inside ? (api.pointer.y - f.y) * 0.00015 * pull : 0)) * k;
          f.vx *= 0.97;
          f.vy *= 0.97;
          f.x = (f.x + f.vx * k + api.w) % api.w;
          f.y = (f.y + f.vy * k + api.h) % api.h;
          const b = Math.max(0, Math.sin(t * 2 * f.sp + f.ph));
          const g = api.ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, glow);
          g.addColorStop(0, `rgba(220,255,120,${0.9 * b})`);
          g.addColorStop(1, "rgba(120,200,40,0)");
          api.ctx.fillStyle = g;
          api.ctx.fillRect(f.x - glow, f.y - glow, glow * 2, glow * 2);
        }
      },
    };
  },
};

// ── Warp starfield ──────────────────────────────────────────────────────
const warp: EffectDef = {
  id: "warp",
  name: "Warp speed",
  category: "Particles",
  kind: "2d",
  blurb: "Flying through stars. Move the pointer to steer, hold it down to punch the throttle.",
  controls: [range("count", "Stars", 100, 2000, 50, 800), range("speed", "Cruise speed", 0.2, 5, 0.1, 1.2), range("streak", "Streak length", 0, 1, 0.05, 0.6)],
  create(api) {
    const stars = Array.from({ length: 2000 }, () => ({ x: rand(-1, 1), y: rand(-1, 1), z: rand(0.05, 1), pz: 1 }));
    let cx = 0.5;
    let cy = 0.5;
    let boost = 1;
    return {
      frame(dt) {
        const k = dt * 60;
        cx += ((api.pointer.inside ? api.pointer.x / api.w : 0.5) - cx) * 0.05;
        cy += ((api.pointer.inside ? api.pointer.y / api.h : 0.5) - cy) * 0.05;
        boost += ((api.pointer.down ? 6 : 1) - boost) * 0.05;
        fade(api, 1 - num(api.params, "streak") * 0.9, "2,2,8");
        const ox = cx * api.w;
        const oy = cy * api.h;
        const f = Math.max(api.w, api.h) * 0.5;
        api.ctx.lineCap = "round";
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const s = stars[i];
          s.pz = s.z;
          s.z -= 0.006 * num(api.params, "speed") * boost * k;
          if (s.z <= 0.01) {
            s.x = rand(-1, 1);
            s.y = rand(-1, 1);
            s.z = 1;
            s.pz = 1;
          }
          const x = ox + (s.x / s.z) * f;
          const y = oy + (s.y / s.z) * f;
          const px = ox + (s.x / s.pz) * f;
          const py = oy + (s.y / s.pz) * f;
          const b = 1 - s.z;
          api.ctx.strokeStyle = `rgba(${200 + b * 55},${210 + b * 45},255,${b})`;
          api.ctx.lineWidth = b * 2.5;
          api.ctx.beginPath();
          api.ctx.moveTo(px, py);
          api.ctx.lineTo(x, y);
          api.ctx.stroke();
        }
      },
    };
  },
};

// ── Confetti ────────────────────────────────────────────────────────────
const confetti: EffectDef = {
  id: "confetti",
  name: "Confetti",
  category: "Particles",
  kind: "2d",
  blurb: "Click to fire a confetti cannon. Pieces flutter and spin as they fall.",
  controls: [palette("brand"), range("amount", "Pieces per shot", 20, 300, 10, 120), toggle("auto", "Celebrate on its own", true)],
  create(api) {
    type C = { x: number; y: number; vx: number; vy: number; rot: number; vr: number; w: number; h: number; hue: number; ph: number };
    let cs: C[] = [];
    let timer = 0;
    const shoot = (x: number, y: number) => {
      for (let i = 0; i < scale(api, num(api.params, "amount")); i++) {
        const a = -Math.PI / 2 + rand(-0.7, 0.7);
        const s = rand(6, 16);
        cs.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: rand(TAU), vr: rand(-0.3, 0.3), w: rand(5, 10), h: rand(3, 6), hue: hueFor(String(api.params.palette)), ph: rand(TAU) });
      }
      if (cs.length > 3000) cs.splice(0, cs.length - 3000);
    };
    return {
      frame(dt) {
        const k = dt * 60;
        timer += dt;
        if (api.params.auto && timer > 2.2) {
          timer = 0;
          shoot(rand(api.w * 0.2, api.w * 0.8), api.h);
        }
        clear(api, "#0b0b12");
        cs = cs.filter((c) => c.y < api.h + 20);
        for (const c of cs) {
          c.vy += 0.25 * k;
          c.vx *= 0.98;
          c.vy *= 0.98;
          c.x += (c.vx + Math.sin(c.ph += 0.1 * k) * 0.8) * k;
          c.y += c.vy * k;
          c.rot += c.vr * k;
          api.ctx.save();
          api.ctx.translate(c.x, c.y);
          api.ctx.rotate(c.rot);
          api.ctx.scale(1, Math.cos(c.ph));
          api.ctx.fillStyle = hsl(c.hue, 60);
          api.ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
          api.ctx.restore();
        }
      },
      down(x, y) {
        shoot(x, y);
      },
    };
  },
};

// ── Meteor shower ───────────────────────────────────────────────────────
const meteors: EffectDef = {
  id: "meteors",
  name: "Meteor shower",
  category: "Particles",
  kind: "2d",
  blurb: "Streaks across a twinkling sky, each leaving a glowing tail.",
  controls: [range("rate", "Meteors", 0.2, 10, 0.2, 2), range("angle", "Angle", 10, 80, 1, 35), range("stars", "Background stars", 0, 600, 20, 250)],
  create(api) {
    const sky = Array.from({ length: 600 }, () => ({ x: rand(), y: rand(), r: rand(0.3, 1.3), ph: rand(TAU) }));
    let ms: { x: number; y: number; v: number; len: number; life: number }[] = [];
    let timer = 0;
    let t = 0;
    return {
      frame(dt) {
        const k = dt * 60;
        t += dt;
        timer += dt * num(api.params, "rate");
        while (timer > 1) {
          timer -= 1;
          ms.push({ x: rand(-0.2, 1.1) * api.w, y: rand(-0.3, 0.4) * api.h, v: rand(10, 22), len: rand(80, 220), life: 0 });
        }
        clear(api, "#04050d");
        for (let i = 0; i < scale(api, num(api.params, "stars")); i++) {
          const s = sky[i];
          api.ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(t * 2 + s.ph)})`;
          api.ctx.fillRect(s.x * api.w, s.y * api.h, s.r, s.r);
        }
        const a = (num(api.params, "angle") * Math.PI) / 180;
        const dx = Math.cos(a);
        const dy = Math.sin(a);
        ms = ms.filter((m) => (m.life += k) < 90 && m.x < api.w + 300 && m.y < api.h + 300);
        for (const m of ms) {
          m.x += dx * m.v * k;
          m.y += dy * m.v * k;
          const g = api.ctx.createLinearGradient(m.x, m.y, m.x - dx * m.len, m.y - dy * m.len);
          g.addColorStop(0, "rgba(255,250,230,0.95)");
          g.addColorStop(1, "rgba(120,160,255,0)");
          api.ctx.strokeStyle = g;
          api.ctx.lineWidth = 2;
          api.ctx.beginPath();
          api.ctx.moveTo(m.x, m.y);
          api.ctx.lineTo(m.x - dx * m.len, m.y - dy * m.len);
          api.ctx.stroke();
        }
      },
    };
  },
};

// ── Bokeh ───────────────────────────────────────────────────────────────
const bokeh: EffectDef = {
  id: "bokeh",
  name: "Bokeh lights",
  category: "Particles",
  kind: "2d",
  blurb: "Out-of-focus city lights drifting slowly, like the background of a night photo.",
  controls: [palette("fire"), range("count", "Lights", 10, 120, 5, 45), range("size", "Size", 10, 120, 5, 50), range("speed", "Drift", 0, 2, 0.05, 0.4)],
  create(api) {
    const ls = Array.from({ length: 120 }, () => ({ x: rand(api.w), y: rand(api.h), r: rand(0.4, 1), vx: rand(-0.3, 0.3), vy: rand(-0.2, 0.2), s: rand(), ph: rand(TAU) }));
    let t = 0;
    return {
      frame(dt) {
        const k = dt * 60;
        t += dt;
        clear(api, "#0a0608");
        api.ctx.globalCompositeOperation = "lighter";
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const l = ls[i];
          l.x = (l.x + l.vx * num(api.params, "speed") * k + api.w) % api.w;
          l.y = (l.y + l.vy * num(api.params, "speed") * k + api.h) % api.h;
          const r = l.r * num(api.params, "size");
          const hue = hueFor(String(api.params.palette), l.s);
          const a = 0.18 + 0.1 * Math.sin(t + l.ph);
          const g = api.ctx.createRadialGradient(l.x, l.y, r * 0.6, l.x, l.y, r);
          g.addColorStop(0, hsl(hue, 60, a));
          g.addColorStop(0.92, hsl(hue, 65, a * 1.4));
          g.addColorStop(1, hsl(hue, 65, 0));
          api.ctx.fillStyle = g;
          api.ctx.beginPath();
          api.ctx.arc(l.x, l.y, r, 0, TAU);
          api.ctx.fill();
        }
      },
    };
  },
};

// ── Galaxy ──────────────────────────────────────────────────────────────
const galaxy: EffectDef = {
  id: "galaxy",
  name: "Spiral galaxy",
  category: "Particles",
  kind: "2d",
  blurb: "Thousands of stars wheeling in spiral arms. Inner stars orbit faster, like the real thing.",
  controls: [range("arms", "Arms", 2, 6, 1, 3), range("twist", "Twist", 0, 6, 0.1, 2.6), range("speed", "Spin", 0, 3, 0.05, 0.6), range("count", "Stars", 500, 8000, 250, 4000)],
  create(api) {
    const stars = Array.from({ length: 8000 }, () => ({ r: Math.pow(rand(), 1.6), arm: Math.floor(rand(6)), off: rand(-0.35, 0.35), ph: rand(TAU), hue: rand() }));
    let t = 0;
    return {
      frame(dt) {
        t += dt * num(api.params, "speed");
        clear(api, "#03030a");
        api.ctx.globalCompositeOperation = "lighter";
        const cx = api.w / 2;
        const cy = api.h / 2;
        const R = Math.min(api.w, api.h) * 0.46;
        const arms = num(api.params, "arms");
        const twist = num(api.params, "twist");
        const g = api.ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 0.35);
        g.addColorStop(0, "rgba(255,230,190,0.5)");
        g.addColorStop(1, "rgba(255,200,150,0)");
        api.ctx.fillStyle = g;
        api.ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const s = stars[i];
          const arm = s.arm % arms;
          const a = (arm / arms) * TAU + s.r * twist * TAU * 0.5 + s.off * (1 - s.r * 0.5) + t / (0.3 + s.r);
          const x = cx + Math.cos(a) * s.r * R;
          const y = cy + Math.sin(a) * s.r * R * 0.62;
          api.ctx.fillStyle = s.r < 0.2 ? "rgba(255,235,200,0.8)" : s.hue < 0.7 ? "rgba(170,200,255,0.65)" : "rgba(255,170,200,0.6)";
          api.ctx.fillRect(x, y, 1.2, 1.2);
        }
      },
    };
  },
};

// ── Vortex ──────────────────────────────────────────────────────────────
const vortex: EffectDef = {
  id: "vortex",
  name: "Vortex",
  category: "Particles",
  kind: "2d",
  blurb: "Particles spiral into a drain that follows the pointer, then respawn at the edges.",
  controls: [palette("ice"), range("count", "Particles", 200, 4000, 100, 1500), range("spin", "Spin", 0.2, 3, 0.1, 1.2), range("suck", "Pull", 0.2, 3, 0.1, 1)],
  create(api) {
    const spawn = () => {
      const a = rand(TAU);
      const r = Math.max(api.w, api.h) * rand(0.4, 0.75);
      return { x: api.w / 2 + Math.cos(a) * r, y: api.h / 2 + Math.sin(a) * r, s: rand() };
    };
    const ps = Array.from({ length: 4000 }, spawn);
    let cx = api.w / 2;
    let cy = api.h / 2;
    return {
      frame(dt) {
        const k = dt * 60;
        cx += ((api.pointer.inside ? api.pointer.x : api.w / 2) - cx) * 0.06;
        cy += ((api.pointer.inside ? api.pointer.y : api.h / 2) - cy) * 0.06;
        fade(api, 0.12, "3,5,10");
        api.ctx.globalCompositeOperation = "lighter";
        const spin = num(api.params, "spin");
        const suck = num(api.params, "suck");
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const p = ps[i];
          const dx = p.x - cx;
          const dy = p.y - cy;
          const d = Math.hypot(dx, dy) || 1;
          const tang = (spin * 260) / (d + 40);
          const rad = (suck * 120) / (d + 60);
          p.x += ((-dy / d) * tang - (dx / d) * rad) * k;
          p.y += ((dx / d) * tang - (dy / d) * rad) * k;
          if (d < 8) Object.assign(p, spawn());
          api.ctx.fillStyle = hsl(hueFor(String(api.params.palette), p.s), 60, Math.min(1, 160 / d));
          api.ctx.fillRect(p.x, p.y, 1.5, 1.5);
        }
      },
    };
  },
};

// ── Smoke ───────────────────────────────────────────────────────────────
const smoke: EffectDef = {
  id: "smoke",
  name: "Smoke plumes",
  category: "Particles",
  kind: "2d",
  blurb: "Soft puffs rise and spread from the pointer, or from the floor when it is away.",
  controls: [range("rate", "Puffs", 1, 12, 1, 5), range("rise", "Rise", 0.2, 3, 0.1, 1), range("spread", "Spread", 0.2, 3, 0.1, 1)],
  create(api) {
    let puffs: { x: number; y: number; vx: number; vy: number; r: number; life: number; max: number; rot: number }[] = [];
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const sc = sprite.getContext("2d")!;
    const g = sc.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(210,210,220,0.35)");
    g.addColorStop(1, "rgba(210,210,220,0)");
    sc.fillStyle = g;
    sc.fillRect(0, 0, 64, 64);
    return {
      frame(dt) {
        const k = dt * 60;
        const n = Math.round(num(api.params, "rate") * (api.lite ? 0.5 : 1));
        for (let i = 0; i < n; i++) {
          const x = api.pointer.inside ? api.pointer.x : rand(api.w * 0.3, api.w * 0.7);
          const y = api.pointer.inside ? api.pointer.y : api.h + 10;
          puffs.push({ x, y, vx: rand(-0.4, 0.4), vy: -rand(0.6, 1.4) * num(api.params, "rise"), r: rand(12, 24), life: 0, max: rand(140, 240), rot: rand(TAU) });
        }
        if (puffs.length > 900) puffs.splice(0, puffs.length - 900);
        clear(api, "#0c0c10");
        puffs = puffs.filter((p) => (p.life += k) < p.max);
        for (const p of puffs) {
          p.x += (p.vx + Math.sin(p.life * 0.03 + p.rot) * 0.3) * k;
          p.y += p.vy * k;
          p.r += 0.35 * num(api.params, "spread") * k;
          api.ctx.globalAlpha = Math.min(1, p.life / 20) * (1 - p.life / p.max);
          api.ctx.drawImage(sprite, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
        }
        api.ctx.globalAlpha = 1;
      },
    };
  },
};

// ── Embers ──────────────────────────────────────────────────────────────
const embers: EffectDef = {
  id: "embers",
  name: "Embers",
  category: "Particles",
  kind: "2d",
  blurb: "Hot sparks rising off a fire below, flickering out as they cool.",
  controls: [range("count", "Embers", 50, 1500, 50, 500), range("heat", "Heat", 0.3, 3, 0.1, 1), toggle("glow", "Fire glow", true)],
  create(api) {
    const make = () => ({ x: rand(api.w), y: api.h + rand(40), vx: rand(-0.5, 0.5), vy: -rand(0.8, 2.4), life: 0, max: rand(80, 220), ph: rand(TAU) });
    const es = Array.from({ length: 1500 }, () => ({ ...make(), y: rand(api.h) }));
    return {
      frame(dt) {
        const k = dt * 60;
        fade(api, 0.3, "8,3,2");
        if (api.params.glow) {
          const g = api.ctx.createLinearGradient(0, api.h, 0, api.h * 0.55);
          g.addColorStop(0, "rgba(255,90,20,0.25)");
          g.addColorStop(1, "rgba(255,60,10,0)");
          api.ctx.fillStyle = g;
          api.ctx.fillRect(0, api.h * 0.55, api.w, api.h * 0.45);
        }
        api.ctx.globalCompositeOperation = "lighter";
        const heat = num(api.params, "heat");
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const e = es[i];
          e.life += k;
          e.x += (e.vx + Math.sin(e.life * 0.05 + e.ph) * 0.5) * k;
          e.y += e.vy * heat * k;
          if (e.life > e.max || e.y < -10) Object.assign(e, make());
          const c = 1 - e.life / e.max;
          api.ctx.fillStyle = `rgba(255,${Math.round(90 + 150 * c)},${Math.round(40 * c)},${c})`;
          api.ctx.fillRect(e.x, e.y, 2, 2);
        }
      },
    };
  },
};

// ── Text dust ───────────────────────────────────────────────────────────
const textDust: EffectDef = {
  id: "text-dust",
  name: "Text dust",
  category: "Particles",
  kind: "2d",
  blurb: "A word made of particles. Sweep the pointer through it to scatter the dust; it settles back into the letters.",
  controls: [{ key: "word", label: "Word", type: "choice", options: ["CEASER", "TECH", "PLAY", "LAB"], value: "CEASER" }, palette("brand"), range("spring", "Snap back", 0.01, 0.2, 0.01, 0.06), range("reach", "Pointer reach", 20, 200, 5, 80)],
  create(api) {
    type D = { x: number; y: number; hx: number; hy: number; vx: number; vy: number; s: number };
    let ds: D[] = [];
    let word = "";
    const build = () => {
      word = String(api.params.word);
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.floor(api.w));
      off.height = Math.max(1, Math.floor(api.h));
      const o = off.getContext("2d")!;
      // Measure at a reference size, then scale so the word fills 85% of the width.
      o.font = `900 100px "Space Grotesk", system-ui, sans-serif`;
      const ref = o.measureText(word).width || 1;
      const size = Math.min((api.w * 0.85 * 100) / ref, api.h * 0.5);
      o.font = `900 ${size}px "Space Grotesk", system-ui, sans-serif`;
      o.textAlign = "center";
      o.textBaseline = "middle";
      o.fillText(word, api.w / 2, api.h / 2);
      const img = o.getImageData(0, 0, off.width, off.height).data;
      const step = api.lite ? 6 : 4;
      const next: D[] = [];
      for (let y = 0; y < off.height; y += step)
        for (let x = 0; x < off.width; x += step)
          if (img[(y * off.width + x) * 4 + 3] > 128) next.push({ x: rand(api.w), y: rand(api.h), hx: x, hy: y, vx: 0, vy: 0, s: rand() });
      ds = next;
    };
    build();
    return {
      resize: build,
      frame(dt) {
        const k = dt * 60;
        if (String(api.params.word) !== word) build();
        clear(api, "#07070c");
        const spring = num(api.params, "spring");
        const reach = num(api.params, "reach");
        for (const d of ds) {
          const dx = d.x - api.pointer.x;
          const dy = d.y - api.pointer.y;
          const dist = Math.hypot(dx, dy);
          if (api.pointer.inside && dist < reach) {
            const f = (1 - dist / reach) * 6;
            d.vx += (dx / (dist || 1)) * f;
            d.vy += (dy / (dist || 1)) * f;
          }
          d.vx = (d.vx + (d.hx - d.x) * spring) * 0.86;
          d.vy = (d.vy + (d.hy - d.y) * spring) * 0.86;
          d.x += d.vx * k;
          d.y += d.vy * k;
          api.ctx.fillStyle = hsl(hueFor(String(api.params.palette), d.s), 62);
          api.ctx.fillRect(d.x, d.y, 2.2, 2.2);
        }
      },
    };
  },
};

// ── Ribbons ─────────────────────────────────────────────────────────────
const ribbons: EffectDef = {
  id: "ribbons",
  name: "Ribbons",
  category: "Particles",
  kind: "2d",
  blurb: "Silk ribbons on springs trail the pointer, each a little looser than the last.",
  controls: [palette(), range("count", "Ribbons", 1, 12, 1, 6), range("length", "Length", 10, 80, 1, 40), range("width", "Width", 1, 12, 0.5, 4)],
  create(api) {
    const rs = Array.from({ length: 12 }, (_, i) => ({
      pts: Array.from({ length: 80 }, () => ({ x: api.w / 2, y: api.h / 2 })),
      stiff: 0.1 + i * 0.03,
      vx: 0,
      vy: 0,
      s: i / 12,
    }));
    let t = 0;
    return {
      frame(dt) {
        const k = dt * 60;
        t += dt;
        fade(api, 0.25, "6,6,10");
        const tx = api.pointer.inside ? api.pointer.x : api.w / 2 + Math.cos(t) * api.w * 0.3;
        const ty = api.pointer.inside ? api.pointer.y : api.h / 2 + Math.sin(t * 1.7) * api.h * 0.3;
        const len = num(api.params, "length");
        api.ctx.lineCap = "round";
        api.ctx.lineJoin = "round";
        for (let i = 0; i < num(api.params, "count"); i++) {
          const r = rs[i];
          const head = r.pts[0];
          r.vx = (r.vx + (tx - head.x) * r.stiff) * 0.72;
          r.vy = (r.vy + (ty - head.y) * r.stiff) * 0.72;
          head.x += r.vx * k;
          head.y += r.vy * k;
          for (let j = 1; j < len; j++) {
            const a = r.pts[j - 1];
            const b = r.pts[j];
            b.x += (a.x - b.x) * 0.45;
            b.y += (a.y - b.y) * 0.45;
          }
          api.ctx.strokeStyle = hsl(hueFor(String(api.params.palette), (r.s + t * 0.05) % 1), 60, 0.8);
          api.ctx.lineWidth = num(api.params, "width");
          api.ctx.beginPath();
          api.ctx.moveTo(r.pts[0].x, r.pts[0].y);
          for (let j = 1; j < len; j++) api.ctx.lineTo(r.pts[j].x, r.pts[j].y);
          api.ctx.stroke();
        }
      },
    };
  },
};

// ── Black hole ──────────────────────────────────────────────────────────
const blackHole: EffectDef = {
  id: "black-hole",
  name: "Black hole",
  category: "Particles",
  kind: "2d",
  blurb: "An accretion disk glowing hot near the event horizon. Click to feed it a burst of matter.",
  controls: [range("count", "Matter", 500, 6000, 250, 2500), range("spin", "Spin", 0.2, 3, 0.1, 1), range("size", "Horizon size", 10, 80, 1, 34)],
  create(api) {
    const make = (r = rand(0.15, 1)) => ({ a: rand(TAU), r, dr: rand(0.0002, 0.0012), tilt: rand(-0.06, 0.06) });
    let ps = Array.from({ length: 6000 }, () => make());
    return {
      frame(dt) {
        const k = dt * 60;
        clear(api, "#020205");
        api.ctx.globalCompositeOperation = "lighter";
        const cx = api.w / 2;
        const cy = api.h / 2;
        const R = Math.min(api.w, api.h) * 0.48;
        const hz = num(api.params, "size");
        for (let i = 0; i < scale(api, num(api.params, "count")); i++) {
          const p = ps[i];
          p.a += (num(api.params, "spin") * 0.02 * k) / Math.max(0.12, p.r);
          p.r -= p.dr * k;
          if (p.r * R < hz) ps[i] = make(1);
          const x = cx + Math.cos(p.a) * p.r * R;
          const y = cy + Math.sin(p.a) * p.r * R * 0.28 + p.tilt * R * p.r;
          const heat = 1 - p.r;
          api.ctx.fillStyle = `rgba(255,${Math.round(120 + heat * 135)},${Math.round(60 + heat * 160)},${0.25 + heat * 0.6})`;
          api.ctx.fillRect(x, y, 1.4, 1.4);
        }
        api.ctx.globalCompositeOperation = "source-over";
        api.ctx.fillStyle = "#000";
        api.ctx.beginPath();
        api.ctx.arc(cx, cy, hz, 0, TAU);
        api.ctx.fill();
        api.ctx.strokeStyle = "rgba(255,200,140,0.5)";
        api.ctx.lineWidth = 1.5;
        api.ctx.stroke();
      },
      down() {
        ps = ps.map((p, i) => (i % 4 === 0 ? make(rand(0.7, 1)) : p));
      },
    };
  },
};

// ── Code rain ───────────────────────────────────────────────────────────
const codeRain: EffectDef = {
  id: "code-rain",
  name: "Code rain",
  category: "Particles",
  kind: "2d",
  blurb: "Falling columns of glyphs, the classic hacker screen.",
  controls: [range("size", "Glyph size", 10, 28, 1, 16), range("speed", "Speed", 0.2, 3, 0.1, 1), { key: "tint", label: "Tint", type: "choice", options: ["green", "amber", "cyan", "brand"], value: "green" }],
  create(api) {
    const glyphs = "アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF<>{}=+*";
    let drops: number[] = [];
    let acc = 0;
    return {
      frame(dt) {
        const size = num(api.params, "size");
        const cols = Math.ceil(api.w / size);
        if (drops.length !== cols) drops = Array.from({ length: cols }, () => rand(-50, 0));
        acc += dt * 60 * num(api.params, "speed");
        if (acc < 2) return;
        acc = 0;
        fade(api, 0.09, "2,6,3");
        const tint = String(api.params.tint);
        const c = tint === "amber" ? "255,180,60" : tint === "cyan" ? "90,220,255" : tint === "brand" ? "220,130,90" : "80,255,120";
        api.ctx.font = `${size}px "JetBrains Mono", monospace`;
        for (let i = 0; i < cols; i++) {
          const y = drops[i] * size;
          api.ctx.fillStyle = "rgba(230,255,235,0.95)";
          api.ctx.fillText(glyphs[Math.floor(rand(glyphs.length))], i * size, y);
          api.ctx.fillStyle = `rgba(${c},0.8)`;
          api.ctx.fillText(glyphs[Math.floor(rand(glyphs.length))], i * size, y - size);
          if (y > api.h && Math.random() > 0.975) drops[i] = 0;
          drops[i]++;
        }
      },
    };
  },
};

// ── DNA helix ───────────────────────────────────────────────────────────
const helix: EffectDef = {
  id: "helix",
  name: "Double helix",
  category: "Particles",
  kind: "2d",
  blurb: "A turning DNA strand drawn in dots and rungs, with depth from size and brightness.",
  controls: [palette("ice"), range("turns", "Turns", 1, 6, 0.5, 3), range("speed", "Spin", 0, 3, 0.05, 1), range("points", "Detail", 20, 120, 5, 60)],
  create(api) {
    let t = 0;
    return {
      frame(dt) {
        t += dt * num(api.params, "speed");
        clear(api, "#05070d");
        const n = num(api.params, "points");
        const turns = num(api.params, "turns");
        const amp = api.h * 0.22;
        const cy = api.h / 2;
        for (let i = 0; i < n; i++) {
          const u = i / (n - 1);
          const x = api.w * 0.08 + u * api.w * 0.84;
          const a = u * turns * TAU + t;
          const z1 = Math.cos(a);
          const z2 = -z1;
          const y1 = cy + Math.sin(a) * amp;
          const y2 = cy - Math.sin(a) * amp;
          api.ctx.strokeStyle = "rgba(255,255,255,0.12)";
          api.ctx.beginPath();
          api.ctx.moveTo(x, y1);
          api.ctx.lineTo(x, y2);
          api.ctx.stroke();
          for (const [y, z, s] of [[y1, z1, 0.1], [y2, z2, 0.6]] as const) {
            api.ctx.fillStyle = hsl(hueFor(String(api.params.palette), s), 50 + z * 20, 0.5 + z * 0.4);
            api.ctx.beginPath();
            api.ctx.arc(x, y, 3 + z * 2, 0, TAU);
            api.ctx.fill();
          }
        }
      },
    };
  },
};

export const PARTICLE_EFFECTS: EffectDef[] = [
  fireworks,
  confetti,
  rain,
  snow,
  bubbles,
  fireflies,
  warp,
  meteors,
  bokeh,
  galaxy,
  vortex,
  blackHole,
  smoke,
  embers,
  textDust,
  ribbons,
  codeRain,
  helix,
];
