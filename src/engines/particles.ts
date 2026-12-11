/**
 * A Canvas 2D particle field with four behaviours:
 *
 *  flow           particles ride a slowly turning noise field; the pointer
 *                 pushes them aside like a hand through smoke
 *  swarm          particles orbit and chase the pointer
 *  sparks         clicks and drags throw bursts that fall under gravity
 *  constellation  slow drifters joined by lines when they come close
 */

export type ParticleMode = "flow" | "swarm" | "sparks" | "constellation";

export type ParticleParams = {
  mode: ParticleMode;
  count: number;
  speed: number;
  size: number;
  /** 0 clears every frame; near 1 leaves long trails. */
  trails: number;
  /** Pointer reach in pixels. */
  reach: number;
  colorMode: "rainbow" | "brand" | "mono";
  /** Draw blending that makes overlapping particles glow. */
  glow: boolean;
};

export const DEFAULT_PARTICLES: ParticleParams = {
  mode: "flow",
  count: 900,
  speed: 1,
  size: 1.6,
  trails: 0.88,
  reach: 140,
  colorMode: "rainbow",
  glow: true,
};

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; hue: number; size: number };

const BRAND_HUES = [18, 40, 175, 265, 140];

// Cheap smooth field: overlapping sine waves stand in for Perlin noise.
const field = (x: number, y: number, t: number) =>
  Math.sin(x * 0.0021 + t * 0.21) * 1.7 + Math.cos(y * 0.0026 - t * 0.17) * 1.3 + Math.sin((x + y) * 0.0013 + t * 0.11);

export class ParticleField {
  private ctx: CanvasRenderingContext2D;
  private canvas: HTMLCanvasElement;
  private ps: P[] = [];
  private raf = 0;
  private t = 0;
  private last = 0;
  private running = false;
  private dpr = 1;
  private pointer = { x: -9999, y: -9999, down: false, active: false };
  params: ParticleParams;

  constructor(canvas: HTMLCanvasElement, params: ParticleParams) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d")!;
    this.params = params;
    this.resize();
  }

  private w() { return this.canvas.width / this.dpr; }
  private h() { return this.canvas.height / this.dpr; }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.canvas.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(r.width * this.dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.reseed();
  }

  private hue() {
    const c = this.params.colorMode;
    if (c === "brand") return BRAND_HUES[Math.floor(Math.random() * BRAND_HUES.length)];
    if (c === "mono") return -1;
    return (this.t * 20 + Math.random() * 60) % 360;
  }

  private spawn(x = Math.random() * this.w(), y = Math.random() * this.h()): P {
    const max = 240 + Math.random() * 360;
    return { x, y, vx: 0, vy: 0, life: Math.random() * max, max, hue: this.hue(), size: 0.6 + Math.random() * 0.9 };
  }

  /** Rebuild the population, e.g. after the count or mode changes. */
  reseed() {
    const n = this.params.mode === "sparks" ? 0 : this.params.mode === "constellation" ? Math.min(this.params.count, 220) : this.params.count;
    this.ps = Array.from({ length: n }, () => {
      const p = this.spawn();
      if (this.params.mode === "constellation") {
        const a = Math.random() * Math.PI * 2;
        p.vx = Math.cos(a) * 0.3;
        p.vy = Math.sin(a) * 0.3;
      }
      return p;
    });
    this.ctx.clearRect(0, 0, this.w(), this.h());
  }

  burst(x: number, y: number, n = 60, power = 6) {
    const hue = this.hue();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = (0.3 + Math.random()) * power;
      const p = this.spawn(x, y);
      p.vx = Math.cos(a) * s;
      p.vy = Math.sin(a) * s - 2;
      p.life = 0;
      p.max = 50 + Math.random() * 70;
      p.hue = hue === -1 ? -1 : hue + (Math.random() - 0.5) * 40;
      this.ps.push(p);
    }
    // Hard cap so a frantic clicker cannot sink the frame rate.
    if (this.ps.length > 4000) this.ps.splice(0, this.ps.length - 4000);
  }

  pointerMove(x: number, y: number) {
    const prev = this.pointer;
    if (this.params.mode === "sparks" && prev.down && prev.active) {
      const d = Math.hypot(x - prev.x, y - prev.y);
      if (d > 6) this.burst(x, y, Math.min(24, Math.round(d / 2)), 3);
    }
    this.pointer = { ...prev, x, y, active: true };
  }

  pointerDown(x: number, y: number) {
    this.pointer = { x, y, down: true, active: true };
    if (this.params.mode === "sparks") this.burst(x, y, 90, 7);
  }

  pointerUp() { this.pointer.down = false; }
  pointerLeave() { this.pointer = { x: -9999, y: -9999, down: false, active: false }; }

  private color(p: P, alpha: number) {
    if (p.hue === -1) return `rgba(235,232,225,${alpha})`;
    return `hsla(${p.hue},90%,62%,${alpha})`;
  }

  private update(dt: number) {
    const { mode, speed, reach } = this.params;
    const w = this.w();
    const h = this.h();
    const ptr = this.pointer;
    const k = dt * 60;

    for (let i = this.ps.length - 1; i >= 0; i--) {
      const p = this.ps[i];
      p.life += k;
      const dx = p.x - ptr.x;
      const dy = p.y - ptr.y;
      const dist = Math.hypot(dx, dy) || 1;

      if (mode === "flow") {
        const a = field(p.x, p.y, this.t) * Math.PI;
        p.vx += Math.cos(a) * 0.12 * speed;
        p.vy += Math.sin(a) * 0.12 * speed;
        if (ptr.active && dist < reach) {
          const f = (1 - dist / reach) * 1.6;
          p.vx += (dx / dist) * f;
          p.vy += (dy / dist) * f;
        }
        p.vx *= 0.92;
        p.vy *= 0.92;
      } else if (mode === "swarm") {
        const tx = ptr.active ? ptr.x : w / 2 + Math.cos(this.t * 0.6) * w * 0.25;
        const ty = ptr.active ? ptr.y : h / 2 + Math.sin(this.t * 0.9) * h * 0.25;
        const sx = tx - p.x;
        const sy = ty - p.y;
        const sd = Math.hypot(sx, sy) || 1;
        // Pull in, plus a sideways push so they orbit rather than collapse.
        p.vx += (sx / sd) * 0.18 * speed + (-sy / sd) * 0.12 * speed;
        p.vy += (sy / sd) * 0.18 * speed + (sx / sd) * 0.12 * speed;
        p.vx *= 0.96;
        p.vy *= 0.96;
      } else if (mode === "sparks") {
        p.vy += 0.18 * k;
        p.vx *= 0.985;
        p.vy *= 0.985;
      } else {
        if (ptr.active && dist < reach) {
          p.vx += (dx / dist) * 0.05;
          p.vy += (dy / dist) * 0.05;
        }
        const sp = Math.hypot(p.vx, p.vy);
        const target = 0.35 * speed;
        if (sp > target) {
          p.vx *= 0.98;
          p.vy *= 0.98;
        }
      }

      p.x += p.vx * k * (mode === "sparks" ? 1 : speed);
      p.y += p.vy * k * (mode === "sparks" ? 1 : speed);

      if (mode === "sparks") {
        if (p.life > p.max || p.y > h + 20) this.ps.splice(i, 1);
        continue;
      }
      if (mode === "constellation") {
        if (p.x < 0) p.x += w;
        if (p.x > w) p.x -= w;
        if (p.y < 0) p.y += h;
        if (p.y > h) p.y -= h;
        continue;
      }
      if (p.life > p.max || p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) this.ps[i] = this.spawn();
    }
  }

  private draw() {
    const ctx = this.ctx;
    const { trails, size, glow, mode, reach } = this.params;
    const w = this.w();
    const h = this.h();

    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = `rgba(6,6,10,${1 - trails})`;
    ctx.fillRect(0, 0, w, h);
    if (glow) ctx.globalCompositeOperation = "lighter";

    if (mode === "constellation") {
      const link = Math.max(60, reach * 0.8);
      ctx.lineWidth = 0.6;
      for (let i = 0; i < this.ps.length; i++) {
        const a = this.ps[i];
        for (let j = i + 1; j < this.ps.length; j++) {
          const b = this.ps[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < link) {
            ctx.strokeStyle = this.color(a, (1 - d / link) * 0.45);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
    }

    for (const p of this.ps) {
      const fade = mode === "sparks" ? 1 - p.life / p.max : Math.min(1, p.life / 40, (p.max - p.life) / 40);
      if (fade <= 0) continue;
      ctx.fillStyle = this.color(p, Math.max(0, fade) * (mode === "constellation" ? 0.9 : 0.75));
      const r = size * p.size * (mode === "constellation" ? 1.6 : 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
  }

  private frame = (now: number) => {
    if (!this.running) return;
    const dt = Math.min((now - this.last) / 1000, 1 / 30);
    this.last = now;
    this.t += dt;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.raf);
  }

  /** One frame without animation, for reduced motion. */
  still() {
    for (let i = 0; i < 40; i++) this.update(1 / 60);
    this.draw();
  }

  destroy() { this.stop(); }
}
