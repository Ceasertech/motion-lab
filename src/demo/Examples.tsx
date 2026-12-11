import { Effect, FluidBackground } from "../index";

/**
 * The components as an app would use them, under the gallery. Everything here
 * is exactly the code shown beside it.
 */
const EXAMPLES: { title: string; code: string; node: JSX.Element }[] = [
  {
    title: "A hero background",
    code: `<Effect effect="aurora" interactive={false} />`,
    node: <Effect effect="aurora" interactive={false} style={{ position: "absolute", inset: 0 }} />,
  },
  {
    title: "A card you can play with",
    code: `<Effect effect="particle-scatter" params={{ sand: "gold" }} label="Sand sculpture" />`,
    node: <Effect effect="particle-scatter" params={{ sand: "gold" }} label="Sand sculpture" style={{ position: "absolute", inset: 0 }} />,
  },
  {
    title: "Fluid behind content",
    code: `<FluidBackground preset="neon" fixed={false} />`,
    node: (
      <div style={{ position: "absolute", inset: 0, background: "#0b0b14" }}>
        <FluidBackground preset="neon" fixed={false} />
      </div>
    ),
  },
];

const Examples = () => (
  <section className="mx-auto max-w-[1700px] px-5 pb-24 md:px-10" aria-labelledby="examples">
    <h2 id="examples" className="font-display text-3xl font-semibold tracking-tight md:text-4xl">
      Drop them into your own pages
    </h2>
    <p className="mt-3 max-w-2xl text-white/70">
      Each one fills its container, so size the wrapper and the effect follows. These three are the components running for real.
    </p>
    <div className="mt-8 grid gap-6 lg:grid-cols-3">
      {EXAMPLES.map((ex) => (
        <figure key={ex.title} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="relative h-64">{ex.node}</div>
          <figcaption className="border-t border-white/10 p-4">
            <p className="text-sm font-semibold">{ex.title}</p>
            <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-white/75">{ex.code}</pre>
          </figcaption>
        </figure>
      ))}
    </div>
  </section>
);

export default Examples;
