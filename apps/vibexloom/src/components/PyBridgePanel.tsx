import { useState } from "react";
import { LoaderCircle, Play, Plug } from "lucide-react";
import { Eyebrow, Badge } from "@/components/ui";
import type { Engine } from "@/lib/engine";
import type { LoomOptions } from "@/lib/types";
import { cn } from "@/utils/cn";

const DEMO_OPTIONS: LoomOptions = {
  seed: 7,
  maxDepth: 4,
  inlineBudget: 6,
  mode: "dag-exec",
  weaveTier: "classic",
  mbaDepth: 0,
  shardCount: 3,
  zCombinatorLoop: false,
  codeIntegritySalt: false,
};

/**
 * Engine check panel — exercises the full React → postMessage → iframe Pyodide
 * (obfuscated) → React round-trip against a tiny demo source.
 *
 * The iframe itself is mounted once by the app shell; this component only
 * drives the shared bridge with read-only-ish engine calls. All logic
 * executes inside the iframe.
 */
export function PyBridgePanel({ engine }: { engine: Engine }) {
  const [input, setInput] = useState("print('hi')");
  const [output, setOutput] = useState<string>("");
  const [pending, setPending] = useState(false);
  const [fail, setFail] = useState<string | null>(null);

  const run = async () => {
    if (pending) return;
    setPending(true);
    setFail(null);
    setOutput("");
    try {
      const result = await engine.generate(input, DEMO_OPTIONS);
      setOutput(
        `signature: ${result.signature}\nbytes: ${result.stats.bytes}\nsyntax: ${result.syntaxOk ? "ok" : "review"}\nforbidden imports: ${result.forbiddenImports}`,
      );
    } catch (err) {
      setFail(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  };

  const tone = engine.ready ? "lime" : fail || engine.error ? "coral" : "soft";
  const status = fail || engine.error
    ? `error · ${fail || engine.error}`
    : engine.ready ? "engine ready" : "loading runtime…";

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-card/70">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Plug size={12} className="text-moss" />
          <Eyebrow>Python engine · round-trip check</Eyebrow>
        </div>
        <Badge tone={tone as never} className="text-[8px]">
          {status}
        </Badge>
      </div>
      <div className="p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="print('hi')"
            aria-label="Engine check source"
            className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-paper-2/70 px-3 font-mono text-[11px] text-ink placeholder:text-faint focus:border-ink focus:outline-none"
          />
          <button
            type="button"
            onClick={run}
            disabled={!engine.ready || pending}
            aria-label="Run engine check"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-lg border border-ink bg-lime px-3 text-[11px] font-semibold text-ink transition hover:bg-lime-deep active:translate-y-px",
              "disabled:cursor-not-allowed disabled:opacity-50",
            )}
          >
            {pending ? <LoaderCircle size={12} className="animate-spin" /> : <Play size={11} fill="currentColor" />}
            {pending ? "Running" : "Run check"}
          </button>
        </div>
        <pre className="mt-2 min-h-[2.5rem] overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-line bg-[#171512] p-2.5 font-mono text-[10.5px] leading-relaxed text-[#d7e2c2]">
          {output || ""}
        </pre>
        <p className="mt-2 font-mono text-[8.5px] leading-relaxed text-faint">
          React → postMessage → iframe Pyodide (obfuscated) → React. Engine code lives behind a
          SHA-256-checked manifest; nothing from this panel is shipped raw.
        </p>
      </div>
    </section>
  );
}
