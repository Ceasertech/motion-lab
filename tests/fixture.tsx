import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Effect, FluidBackground, FluidSim, DEFAULT_FLUID, type EffectHandle } from "../src";

function Fixture() {
  const [paused, setPaused] = useState(false);
  const [lite, setLite] = useState(true);
  const [palette, setPalette] = useState("neon");
  const [opacity, setOpacity] = useState(1);
  const [effect, setEffect] = useState("aurora");
  const [taps, setTaps] = useState(0);
  const handle = useRef<EffectHandle>(null);
  return (
    <>
      <button onClick={() => setPaused(!paused)}>Pause/resume</button>
      <button onClick={() => setLite(!lite)}>Toggle quality</button>
      <button onClick={() => setPalette(palette === "neon" ? "house" : "neon")}>Change fluid preset</button>
      <button onClick={() => setOpacity(0.4)}>Change opacity</button>
      <button onClick={() => setEffect("particle-scatter")}>Switch effect</button>
      <button onClick={() => handle.current?.restart()}>Restart effect</button>
      <div id="effect" style={{ width: 320, height: 220, position: "relative" }}>
        <button id="underneath" onClick={() => setTaps((n) => n + 1)}>Taps: {taps}</button>
        <Effect effect={effect} interactive={false} ref={handle} lite={lite} paused={paused} style={{ position: "absolute", inset: 0 }} />
      </div>
      <div id="fluid" style={{ width: 320, height: 220, position: "relative" }}>
        <FluidBackground fixed={false} preset={palette === "neon" ? "neon" : "house"} opacity={opacity} colors={["#27f", "invalid"]} />
      </div>
    </>
  );
}

Object.assign(window, {
  checkFluidResize() {
    const canvas = document.createElement("canvas");
    canvas.width = 320;
    canvas.height = 200;
    const params = { ...DEFAULT_FLUID };
    const sim = FluidSim.create(canvas, params, { simResolution: 16, dyeResolution: 32 });
    if (!sim) throw new Error("Unable to run GPU fluid test");
    const gl = (canvas.getContext("webgl2") || canvas.getContext("webgl"))!;
    const initial = gl.getError();
    canvas.width = 240;
    canvas.height = 100;
    sim.resize();
    sim.still();
    canvas.width = 1;
    canvas.height = 8000;
    sim.resize();
    sim.still();
    const after = gl.getError();
    sim.destroy();
    const lost = gl.isContextLost();
    const next = FluidSim.create(canvas, params, { simResolution: 16, dyeResolution: 32 });
    if (!next) throw new Error("Cannot reinitialize fluid on same canvas");
    next.still();
    next.destroy();
    return { initial, after, lost };
  },
});

createRoot(document.getElementById("root")!).render(<StrictMode><Fixture /></StrictMode>);
