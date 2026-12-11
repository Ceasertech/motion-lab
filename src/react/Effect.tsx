import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";
import { ALL_EFFECTS } from "../engines/effects/registry";
import type { EffectDef, Params, Pointer } from "../engines/effects/core";
import { createEngine, defaults, isLite, prefersReduced, type Engine } from "./engines";

export type EffectProps = {
  /** An effect id from the gallery (e.g. "aurora", "particle-scatter"), or a definition. */
  effect: string | EffectDef;
  /** Slider values to override. Anything left out keeps its default. Changes apply live. */
  params?: Params;
  /** Let the pointer stir, blow or click the effect. Default true. */
  interactive?: boolean;
  /** Freeze on the current frame. */
  paused?: boolean;
  /** Force the lighter version (fewer particles, lower resolution). Default: automatic. */
  lite?: boolean;
  className?: string;
  style?: CSSProperties;
  /** Accessible label. Decorative backgrounds can leave it out. */
  label?: string;
};

export type EffectHandle = {
  /** For "particle-scatter" and "sand-3d": turn a picture into the figure. */
  loadImage: (file: Blob) => Promise<void>;
  /** Start the effect over from scratch. */
  restart: () => void;
};

const findEffect = (effect: string | EffectDef): EffectDef | undefined =>
  typeof effect === "string" ? ALL_EFFECTS.find((e) => e.id === effect) : effect;

/**
 * Drop any effect from the library into a page. It fills its container, so
 * give the wrapper a size: a hero, a card, or `position: fixed; inset: 0`
 * for a full-page background.
 *
 * It pauses itself when scrolled off screen or when the tab is hidden, and
 * shows a still frame for visitors who ask for reduced motion.
 */
export const Effect = forwardRef<EffectHandle, EffectProps>(function Effect(
  { effect, params, interactive = true, paused = false, lite: liteProp, className, style, label },
  ref,
) {
  const def = findEffect(effect);
  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const pointer = useRef<Pointer>({ x: -9999, y: -9999, px: -9999, py: -9999, down: false, inside: false });
  const [nonce, setNonce] = useState(0);
  const [inView, setInView] = useState(true);
  const [lite] = useState(() => liteProp ?? isLite());
  const [reduced] = useState(prefersReduced);
  const merged = useMemo(() => (def ? { ...defaults(def), ...params } : {}), [def, params]);
  const mergedRef = useRef(merged);
  mergedRef.current = merged;
  // A released WebGL context cannot be reused, so every rebuild gets a new canvas.
  const canvasKey = useMemo(() => Math.random().toString(36).slice(2), [def, lite, nonce]);

  useImperativeHandle(ref, () => ({
    loadImage: async (file) => {
      await engine.current?.loadImage?.(file);
    },
    restart: () => setNonce((n) => n + 1),
  }));

  useEffect(() => {
    const canvas = baseRef.current;
    if (!canvas || !def) return;
    const live = { ...mergedRef.current };
    const e = createEngine(def, canvas, overlayRef.current, live, pointer.current, lite);
    if (!e) return;
    e.setParams(live);
    engine.current = e;
    return () => {
      e.destroy();
      engine.current = null;
    };
  }, [def, lite, nonce, canvasKey]);

  useEffect(() => {
    engine.current?.setParams(merged);
  }, [merged]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([en]) => setInView(en.isIntersecting), { threshold: 0.05 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const sync = () => {
      const e = engine.current;
      if (!e) return;
      if (!paused && !reduced && inView && !document.hidden) e.start();
      else {
        e.stop();
        if (reduced || paused) e.still();
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [paused, reduced, inView, canvasKey]);

  // Wheel zoom for the 3D effects, without scrolling the page underneath.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !interactive || !def || (def.kind !== "sand3d" && def.kind !== "scatter3d")) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      engine.current?.wheel?.(e.deltaY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [def, interactive]);

  if (!def) {
    if (typeof console !== "undefined") console.warn(`[motion-lab] unknown effect "${String(effect)}"`);
    return null;
  }

  const local = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  return (
    <div
      ref={wrapRef}
      className={className}
      style={{ position: "relative", overflow: "hidden", touchAction: interactive ? "none" : undefined, ...style }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <canvas key={`b-${canvasKey}`} ref={baseRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      {def.kind === "fluid" && def.sparks && (
        <canvas key={`o-${canvasKey}`} ref={overlayRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} />
      )}
      {interactive && (
        <div
          style={{ position: "absolute", inset: 0 }}
          onPointerMove={(e) => {
            const p = local(e);
            Object.assign(pointer.current, { x: p.x, y: p.y, inside: true });
            engine.current?.move(p.x, p.y);
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            const p = local(e);
            Object.assign(pointer.current, { x: p.x, y: p.y, px: p.x, py: p.y, down: true, inside: true });
            engine.current?.down(p.x, p.y);
          }}
          onPointerUp={() => {
            pointer.current.down = false;
            engine.current?.up();
          }}
          onPointerLeave={() => {
            Object.assign(pointer.current, { inside: false, down: false });
            engine.current?.leave();
          }}
        />
      )}
    </div>
  );
});

export default Effect;
