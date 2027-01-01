import { useEffect, useRef, useState, type CSSProperties } from "react";
import { DEFAULT_FLUID, FluidSim, type FluidParams } from "../engines/fluid";
import { isLite } from "./engines";
import { observeInView, observeResize, subscribeMedia } from "./visibility";
import { FLUID_PRESETS, type FluidPresetName } from "./fluidPresets";

export type FluidBackgroundProps = {
  /** A named look. Default "house". */
  preset?: FluidPresetName;
  /** Your own colours as hex strings; overrides the preset's palette. */
  colors?: string[];
  /** Fine-tune the motion (curl, dyeFade, force, splatRadius...). */
  params?: Partial<FluidParams>;
  /** Layer opacity, 0 to 1. Default: the preset's. */
  opacity?: number;
  /** "multiply" for light pages, "screen" for dark ones, "normal" to paint over. Default: the preset's. */
  blend?: "multiply" | "screen" | "normal";
  /** Cover the whole viewport (default) or just fill the parent. */
  fixed?: boolean;
  /** Stacking order. Put it above your artwork and below your text and header. Default 0. */
  zIndex?: number;
  className?: string;
  style?: CSSProperties;
};

export const hex = (h: string): [number, number, number] | null => {
  const value = h.trim().replace(/^#/, "");
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value)) return null;
  const expanded = value.length === 3 ? [...value].map((c) => c + c).join("") : value;
  const n = Number.parseInt(expanded, 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/**
 * A live fluid simulation as a page background.
 *
 * Click-through, so it never takes a tap or focus; the pointer stirs it from
 * anywhere on the page. It draws only the dye, transparently, and blends into
 * the page beneath. Phones get a lower resolution and a fainter, smaller
 * brush; it pauses when the tab is hidden; and visitors who ask for less
 * motion get one still frame instead. Devices without WebGL show nothing.
 */
export const FluidBackground = ({
  preset = "house",
  colors,
  params,
  opacity,
  blend,
  fixed = true,
  zIndex = 0,
  className,
  style,
}: FluidBackgroundProps) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const look = FLUID_PRESETS[preset] ?? FLUID_PRESETS.house;
  const layerOpacity = opacity ?? look.opacity;
  const [lite, setLite] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const lowPower = isLite();
    setLite(lowPower);
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    let inView = true;
    let hasDrawn = false;

    const fit = () => {
      const scale = lowPower ? 0.6 : 1;
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      const changed = canvas.width !== w || canvas.height !== h;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      return changed;
    };
    fit();
    const custom = colors?.map(hex).filter((c): c is [number, number, number] => c !== null);

    const merged: FluidParams = {
      ...DEFAULT_FLUID,
      autoSplats: true,
      splatInterval: 2.5,
      dyeStrength: 0.22,
      pressureIterations: lowPower ? 8 : 16,
      ...look.params,
      ...(custom?.length ? { palette: custom } : {}),
      ...params,
    };
    const sim = FluidSim.create(canvas, merged, lowPower ? { simResolution: 64, dyeResolution: 256 } : { simResolution: 96, dyeResolution: 512 }, true);
    if (!sim) return;
    if (lowPower) {
      // A narrow screen: the same splat covers far more of the text.
      sim.params.splatRadius = (merged.splatRadius ?? 0.25) * 0.55;

    }

    sim.randomSplats(4);
    let prev: { x: number; y: number } | null = null;
    const onLeave = () => (prev = null);
    const active = () => inView && !document.hidden && !query?.matches;
    const sync = () => {
      if (active()) {
        sim.start();
        hasDrawn = true;
      } else {
        sim.stop();
        onLeave();
        if (!hasDrawn && inView && !document.hidden && query?.matches) {
          for (let i = 0; i < 30; i++) sim.still();
          hasDrawn = true;
        }
      }
    };
    const onMove = (e: PointerEvent) => {
      if (!active()) return;
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (x < 0 || y < 0 || x > r.width || y > r.height) {
        onLeave();
        return;
      }
      if (prev) sim.pointerMove(x, y, prev.x, prev.y);
      prev = { x, y };
    };
    const onResize = () => {
      if (!fit()) return;
      sim.resize();
      sim.randomSplats(3);
      if (query?.matches && inView && !document.hidden) sim.still();
    };

    const disconnectResize = observeResize(canvas, onResize);
    const disconnectVisibility = observeInView(canvas, (visible) => {
      inView = visible;
      sync();
    });
    const unsubscribeMedia = subscribeMedia(query, sync);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", sync);
    sync();

    return () => {
      disconnectResize();
      disconnectVisibility();
      unsubscribeMedia();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", sync);
      sim.destroy();
    };
    // Rebuilt when the look changes; colours compared by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, fixed, colors?.join(","), JSON.stringify(params)]);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={className}
      style={{
        position: fixed ? "fixed" : "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex,
        opacity: layerOpacity * (lite ? 0.65 : 1),
        mixBlendMode: blend ?? look.blend,
        ...style,
      }}
    />
  );
};

export default FluidBackground;
