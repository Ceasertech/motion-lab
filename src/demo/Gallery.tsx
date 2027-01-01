import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Pause, Play, RotateCcw, Search } from "lucide-react";
import { ALL_EFFECTS, CATEGORIES } from "../engines/effects/registry";
import type { Control, EffectDef, Params, Pointer } from "../engines/effects/core";
import { observeInView } from "../react/visibility";
import { createEngine, defaults, isLite, prefersReduced, type Engine } from "../react/engines";

/**
 * The demo gallery: every effect in the library on one page. Pick one on
 * the left, play with it on the stage, tune it with the sliders. The address
 * bar keeps the effect's id, so a favourite can be shared as a link.
 */

/** The code to use this effect, as tuned: only sliders moved off their defaults are listed. */
const UsageSnippet = ({ def, params }: { def: EffectDef; params: Params }) => {
  const [copied, setCopied] = useState(false);
  const base = defaults(def);
  const changed = Object.entries(params).filter(([k, v]) => base[k] !== v);
  const code =
    changed.length === 0
      ? `<Effect effect="${def.id}" />`
      : `<Effect\n  effect="${def.id}"\n  params={{ ${changed.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(", ")} }}\n/>`;
  return (
    <div className="rounded-xl border border-white/10 bg-black/40">
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
        <span className="font-mono text-xs text-white/55">Use it</span>
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(code).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            });
          }}
          className="text-xs text-white/70 underline underline-offset-4 hover:text-white"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-white/85">{code}</pre>
    </div>
  );
};

/** Upload a picture for a 3D effect, with a live status line. */
const SandUpload = ({
  engine,
  onLoaded,
  title = "Build a picture in sand",
  blurb = "Upload a picture, or drop one on the tray. The sand rains down and paints it, then it is yours to wreck. Your picture stays on your device.",
  doneText = "Built. Now pour, dig or orbit it.",
}: {
  engine: React.MutableRefObject<Engine | null>;
  onLoaded: () => void;
  title?: string;
  blurb?: string;
  doneText?: string;
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState("");
  const uploadRequest = useRef(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      const p = engine.current?.progress?.() ?? -1;
      if (p < 0) setStatus("");
      else if (p < 1) setStatus(`Building your picture: ${Math.round(p * 100)}%`);
      else setStatus(doneText);
    }, 400);
    return () => window.clearInterval(id);
  }, [engine, doneText]);

  const load = async (file?: File | null) => {
    if (!file) return;
    const request = ++uploadRequest.current;
    setError("");
    if (!file.type.startsWith("image/")) {
      setError("That file is not a picture. Try a JPG, PNG or WebP.");
      return;
    }
    try {
      const current = engine.current;
      if (!current?.loadImage) throw new Error("Effect is unavailable");
      await current.loadImage(file);
      if (request === uploadRequest.current && current === engine.current) onLoaded();
    } catch {
      if (request === uploadRequest.current) setError("That picture could not be read. Try another one.");
    }
  };

  return (
    <div className="rounded-xl border border-white/15 bg-white/[0.04] p-4">
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-white/65">{blurb}</p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(e) => {
          void load(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="mt-3 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-white/90"
      >
        Upload a picture
      </button>
      {status && (
        <p className="mt-3 text-xs text-white/80" aria-live="polite">
          {status}
        </p>
      )}
      {error && (
        <p className="mt-3 text-xs text-rose-300" role="alert">
          {error}
        </p>
      )}
      <SandDrop engineLoad={load} />
    </div>
  );
};

/** Lets a picture be dropped anywhere on the stage. Rendered inside the upload card, wired to the stage by id. */
const SandDrop = ({ engineLoad }: { engineLoad: (file?: File | null) => void }) => {
  // Always call the latest loader without re-binding the listeners each render.
  const latest = useRef(engineLoad);
  latest.current = engineLoad;
  useEffect(() => {
    const stage = document.getElementById("lab-stage");
    if (!stage) return;
    const over = (e: DragEvent) => {
      e.preventDefault();
      stage.dataset.drop = "on";
    };
    const leave = () => delete stage.dataset.drop;
    const drop = (e: DragEvent) => {
      e.preventDefault();
      delete stage.dataset.drop;
      latest.current(e.dataTransfer?.files?.[0]);
    };
    stage.addEventListener("dragover", over);
    stage.addEventListener("dragleave", leave);
    stage.addEventListener("drop", drop);
    return () => {
      stage.removeEventListener("dragover", over);
      stage.removeEventListener("dragleave", leave);
      stage.removeEventListener("drop", drop);
    };
  }, []);
  return null;
};

// ── Controls ────────────────────────────────────────────────────────────

const ControlView = ({ c, value, onChange }: { c: Control; value: Params[string]; onChange: (v: Params[string]) => void }) => {
  if (c.type === "range") {
    const decimals = c.step < 0.01 ? 3 : c.step < 1 ? 2 : 0;
    return (
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="flex justify-between gap-3 text-white/80">
          {c.label}
          <span className="font-mono text-xs tabular-nums text-white/60">{Number(value).toFixed(decimals)}</span>
        </span>
        <input type="range" min={c.min} max={c.max} step={c.step} value={Number(value)} onChange={(e) => onChange(Number(e.target.value))} className="lab-range" />
      </label>
    );
  }
  if (c.type === "toggle")
    return (
      <label className="flex items-center justify-between gap-3 text-sm text-white/80">
        {c.label}
        <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-white" />
      </label>
    );
  return (
    <fieldset className="text-sm">
      <legend className="mb-1.5 text-white/80">{c.label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {c.options.map((o) => (
          <button
            key={o}
            type="button"
            aria-pressed={value === o}
            onClick={() => onChange(o)}
            className={`rounded-full border px-3 py-1 text-xs capitalize transition-colors ${value === o ? "border-white bg-white text-black" : "border-white/25 text-white/80 hover:border-white/60"}`}
          >
            {o}
          </button>
        ))}
      </div>
    </fieldset>
  );
};

// ── Stage ───────────────────────────────────────────────────────────────

const Stage = ({ def, lite, onPrev, onNext }: { def: EffectDef; lite: boolean; onPrev: () => void; onNext: () => void }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);
  const pointer = useRef<Pointer>({ x: -9999, y: -9999, px: -9999, py: -9999, down: false, inside: false });
  const [params, setParams] = useState<Params>(() => defaults(def));
  const [playing, setPlaying] = useState(() => !prefersReduced());
  const hasDrawn = useRef(false);
  const [failed, setFailed] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [inView, setInView] = useState(true);
  const paramsRef = useRef(params);
  paramsRef.current = params;
  const canvasKey = `${def.id}:${lite}:${nonce}`;

  // Build the engine for this effect (and rebuild on reset).
  useEffect(() => {
    const canvas = baseRef.current;
    if (!canvas) return;
    setFailed(false);
    const live = { ...paramsRef.current };
    const e: Engine | null = createEngine(def, canvas, overlayRef.current, live, pointer.current, lite);
    if (!e) {
      setFailed(true);
      return;
    }
    e.setParams(live);
    hasDrawn.current = false;
    engine.current = e;
    return () => {
      e?.destroy();
      engine.current = null;
    };
    // The engine reads live params through setParams; it is only rebuilt on reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def, lite, nonce]);

  useEffect(() => {
    engine.current?.setParams(params);
  }, [params]);

  // Zoom with the wheel on 3D effects. A non-passive listener so the page
  // does not scroll underneath while zooming.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || (def.kind !== "sand3d" && def.kind !== "scatter3d")) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      engine.current?.wheel?.(e.deltaY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [def.kind]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    return observeInView(el, setInView, 0.1);
  }, []);

  useEffect(() => {
    const sync = () => {
      const e = engine.current;
      if (!e) return;
      if (playing && inView && !document.hidden) {
        e.start();
        hasDrawn.current = true;
      } else {
        e.stop();
        if (!playing && !hasDrawn.current && inView && !document.hidden) {
          e.still();
          hasDrawn.current = true;
        }
      }
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [playing, inView, nonce, def, failed, lite]);

  const local = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const set = (k: string) => (v: Params[string]) => setParams((p) => ({ ...p, [k]: v }));

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      <div className="xl:col-span-8">
        <div
          ref={wrapRef}
          id="lab-stage"
          className="relative h-[66vh] min-h-[380px] overflow-hidden rounded-2xl border border-white/10 bg-black data-[drop=on]:ring-2 data-[drop=on]:ring-white"
          style={{ touchAction: "none" }}
        >
          {/* Keyed by restart and quality so engine changes get a fresh canvas. */}
          <canvas key={`base-${canvasKey}`} ref={baseRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
          {def.kind === "fluid" && def.sparks && (
            <canvas key={`overlay-${canvasKey}`} ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true" />
          )}
          {failed && (
            <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-white/70">
              This device's graphics cannot run this one. Try another effect from the list.
            </p>
          )}
          {/* One surface takes all pointer input, whatever the engine. */}
          <div
            className="absolute inset-0 cursor-crosshair"
            role="img"
            aria-label={`${def.name}: interactive animation`}
            onPointerMove={(e) => {
              const p = local(e);
              Object.assign(pointer.current, { x: p.x, y: p.y, inside: true });
              engine.current?.move(p.x, p.y);
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              const p = local(e);
              Object.assign(pointer.current, { x: p.x, y: p.y, px: p.x, py: p.y, down: true, inside: true });
              engine.current?.down(p.x, p.y);
            }}
            onPointerUp={() => {
              pointer.current.down = false;
              engine.current?.up();
            }}
            onPointerCancel={() => {
              Object.assign(pointer.current, { inside: false, down: false });
              engine.current?.leave();
            }}
            onLostPointerCapture={() => {
              pointer.current.down = false;
              engine.current?.up();
            }}
            onPointerLeave={() => {
              Object.assign(pointer.current, { inside: false, down: false });
              engine.current?.leave();
            }}
          />
          <div className="absolute right-3 top-3 flex gap-2">
            {[
              { label: playing ? "Pause" : "Play", icon: playing ? Pause : Play, on: () => setPlaying((p) => !p) },
              { label: "Restart", icon: RotateCcw, on: () => setNonce((n) => n + 1) },
              { label: "Full screen", icon: Maximize2, on: () => wrapRef.current?.requestFullscreen?.() },
            ].map(({ label, icon: Icon, on }) => (
              <button key={label} type="button" onClick={on} aria-label={label} title={label} className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/80">
                <Icon className="h-4 w-4" />
              </button>
            ))}
          </div>
          <div className="absolute bottom-3 left-3 flex gap-2">
            <button type="button" onClick={onPrev} aria-label="Previous effect" className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/80">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button type="button" onClick={onNext} aria-label="Next effect" className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur hover:bg-black/80">
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
      <aside className="flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.04] p-6 xl:col-span-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-white/50">{def.category}</p>
          <h2 className="mt-1 font-display text-2xl font-semibold text-white">{def.name}</h2>
          <p className="mt-2 text-sm leading-relaxed text-white/70">{def.blurb}</p>
        </div>
        <UsageSnippet def={def} params={params} />
        {def.kind === "sand3d" && (
          // A built picture would be buried by the automatic pour, so it stops.
          <SandUpload engine={engine} onLoaded={() => setParams((p) => ({ ...p, autoPour: false }))} />
        )}
        {def.kind === "scatter3d" && (
          <SandUpload
            engine={engine}
            title="Turn a picture into sand"
            blurb="Upload a picture, or drop one on the stage. The grains fly in and build it, then move through it to blow the sand away. Your picture stays on your device."
            doneText="Your picture is in. Move through it to blow the sand."
            onLoaded={() => setParams((p) => ({ ...p, shape: "picture" }))}
          />
        )}
        {def.controls.map((c) => (
          <ControlView key={c.key} c={c} value={params[c.key]} onChange={set(c.key)} />
        ))}
        <button type="button" onClick={() => setParams(defaults(def))} className="self-start text-xs text-white/60 underline underline-offset-4 hover:text-white">
          Reset sliders
        </button>
      </aside>
    </div>
  );
};

// ── Page ────────────────────────────────────────────────────────────────

const idFromHash = () => {
  const id = typeof window !== "undefined" ? window.location.hash.slice(1) : "";
  return ALL_EFFECTS.some((e) => e.id === id) ? id : ALL_EFFECTS[0].id;
};

const Gallery = () => {
  const [lite] = useState(isLite);
  const [id, setId] = useState(idFromHash);
  const [query, setQuery] = useState("");
  const def = ALL_EFFECTS.find((e) => e.id === id) ?? ALL_EFFECTS[0];

  useEffect(() => {
    const onHash = () => setId(idFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const pick = useCallback((next: string) => {
    setId(next);
    history.replaceState(null, "", `#${next}`);
  }, []);

  const step = useCallback(
    (dir: 1 | -1) => {
      const i = ALL_EFFECTS.findIndex((e) => e.id === id);
      pick(ALL_EFFECTS[(i + dir + ALL_EFFECTS.length) % ALL_EFFECTS.length].id);
    },
    [id, pick],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ALL_EFFECTS.filter((e) => `${e.name} ${e.category} ${e.blurb}`.toLowerCase().includes(q)) : ALL_EFFECTS;
  }, [query]);

  return (
    <div className="min-h-screen bg-[#07070b] text-white">
      <main id="main" className="mx-auto max-w-[1700px] px-5 pb-24 pt-14 md:px-10">
        <header className="mb-10 max-w-3xl">
          <h1 className="font-display text-4xl font-semibold tracking-tight md:text-6xl">
            Motion Lab
            <span className="block text-white/55">Particles, physics and fluid.</span>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-white/75">
            {ALL_EFFECTS.length} effects, each one a drop-in component. Pick one, play with it, tune the sliders, then copy its id into{" "}
            <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-sm">{"<Effect effect=\"…\" />"}</code>.
            {lite && " You are on the lighter version for phones and slower machines."}
          </p>
        </header>

        <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
          <nav aria-label="Effects" className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pr-2">
            <label className="relative mb-5 block">
              <span className="sr-only">Search effects</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search effects"
                className="w-full rounded-full border border-white/15 bg-white/[0.04] py-2 pl-9 pr-4 text-sm text-white placeholder:text-white/40 focus:border-white/50 focus:outline-none"
              />
            </label>
            {CATEGORIES.map((cat) => {
              const items = filtered.filter((e) => e.category === cat);
              if (!items.length) return null;
              return (
                <div key={cat} className="mb-6">
                  <p className="mb-2 font-mono text-xs uppercase tracking-[0.16em] text-white/45">
                    {cat} · {items.length}
                  </p>
                  <ul className="flex flex-wrap gap-1.5 lg:flex-col lg:gap-0.5">
                    {items.map((e) => (
                      <li key={e.id}>
                        <button
                          type="button"
                          onClick={() => pick(e.id)}
                          aria-current={e.id === id ? "true" : undefined}
                          className={`w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors ${e.id === id ? "bg-white text-black" : "text-white/75 hover:bg-white/10 hover:text-white"}`}
                        >
                          {e.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
            {!filtered.length && <p className="text-sm text-white/60">Nothing matches that search.</p>}
          </nav>

          <Stage key={def.id} def={def} lite={lite} onPrev={() => step(-1)} onNext={() => step(1)} />
        </div>
      </main>
    </div>
  );
};

export default Gallery;
