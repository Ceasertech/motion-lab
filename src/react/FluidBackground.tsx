import { useEffect, useRef, type CSSProperties } from "react";
import { DEFAULT_FLUID, FluidSim, type FluidParams } from "../engines/fluid";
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

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.replace("#", ""), 16);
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

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const lite =
      window.matchMedia?.("(pointer: coarse)").matches || window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;
    const reduce = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const size = () => (fixed ? { w: window.innerWidth, h: window.innerHeight } : { w: canvas.clientWidth, h: canvas.clientHeight });
    const fit = () => {
      const scale = lite ? 0.6 : 1;
      const { w, h } = size();
      canvas.width = Math.max(1, Math.round(w * scale));
      canvas.height = Math.max(1, Math.round(h * scale));
    };
    fit();

    const merged: FluidParams = {
      ...DEFAULT_FLUID,
      autoSplats: true,
      splatInterval: 2.5,
      dyeStrength: 0.22,
      pressureIterations: lite ? 8 : 16,
      ...look.params,
      ...(colors?.length ? { palette: colors.map(hex) } : {}),
      ...params,
    };
    const sim = FluidSim.create(canvas, merged, lite ? { simResolution: 64, dyeResolution: 256 } : { simResolution: 96, dyeResolution: 512 }, true);
    if (!sim) return;
    if (lite) {
      // A narrow screen: the same splat covers far more of the text.
      sim.params.splatRadius = (merged.splatRadius ?? 0.25) * 0.55;
      canvas.style.opacity = String(layerOpacity * 0.65);
    }

    sim.randomSplats(4);
    if (reduce) {
      for (let i = 0; i < 30; i++) sim.still();
      return () => sim.destroy();
    }

    let prev: { x: number; y: number } | null = null;
    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (prev) sim.pointerMove(x, y, prev.x, prev.y);
      prev = { x, y };
    };
    const onLeave = () => (prev = null);
    const onResize = () => {
      fit();
      sim.resize();
      sim.randomSplats(3);
    };
    const onVisibility = () => (document.hidden ? sim.stop() : sim.start());

    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    sim.start();

    return () => {
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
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
        opacity: layerOpacity,
        mixBlendMode: blend ?? look.blend,
        ...style,
      }}
    />
  );
};

export default FluidBackground;
