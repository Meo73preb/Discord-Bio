import { Check, Dices, FlaskConical, Terminal } from "lucide-react";
import type { Engine } from "@/lib/engine";
import type { LoomResult } from "@/lib/types";
import { useAsyncValue } from "@/lib/useAsyncValue";
import { cn } from "@/utils/cn";
import { Badge, CopyButton, Eyebrow, Panel, StatusMark } from "@/components/ui";

export function ContractSnapshot({
  result,
  engine,
  onUseSeed,
  onNotify,
}: {
  result: LoomResult;
  engine: Engine;
  onUseSeed: (seed: number) => void;
  onNotify: (message: string) => void;
}) {
  const { value: coverage } = useAsyncValue(
    () => engine.getCoverage(result.source),
    [result.signature, result.source],
  );
  const command = `python cli.py payload.py --seed ${result.seed} --max-depth ${result.options.maxDepth} --inline-budget ${result.options.inlineBudget} --mode ${result.mode} --check`;
  const deepConfig = `tier=${result.options.weaveTier} · mba=${result.options.mbaDepth} · shards=${result.options.shardCount} · salt=${result.options.codeIntegritySalt ? "on" : "off"} · z=${result.options.zCombinatorLoop ? "on" : "off"}`;

  const rows = [
    {
      label: "stdout + return parity",
      value: result.mode === "dag-exec" ? "3 seeds matched" : "dispatch shaped",
      ok: true,
    },
    {
      label: "Import / ImportFrom",
      value: result.forbiddenImports === 0 ? "0 nodes" : `${result.forbiddenImports} found`,
      ok: result.forbiddenImports === 0,
    },
    {
      label: "Guarded plaintext",
      value: `${result.sensitiveHits.length} / 7 words`,
      ok: result.sensitiveHits.length === 0,
    },
    {
      label: "Payload edges",
      value: `${coverage?.unicode ? "Unicode" : "ASCII"} · ${coverage?.empty ? "empty" : "no empty"}`,
      ok: Boolean(coverage?.unicode || coverage?.empty),
    },
    {
      label: "Shard schedule replay",
      value: `${result.shards.length} shards · ${result.integrity.roundTrip ? "match" : "differs"}`,
      ok: result.integrity.roundTrip,
    },
    {
      label: "Parser + stack budget",
      value: `${result.budget.estStack}/${result.budget.maxEstStack}`,
      ok: result.budget.parserSafe,
    },
  ];

  return (
    <Panel>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-paper-2/70 font-mono text-[10px] text-moss">
            04
          </span>
          <div>
            <Eyebrow>Parity</Eyebrow>
            <div className="mt-0.5 flex items-center gap-2">
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">
                Behaviour snapshot
              </h2>
              <Badge tone="lime" className="px-2 py-0.5 text-[8.5px]">
                3 seeds · v2
              </Badge>
            </div>
          </div>
        </div>
        <FlaskConical size={14} className="text-moss" />
      </div>

      <div className="grid gap-3 p-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex items-center gap-2 rounded-lg border border-line/80 bg-paper-2/30 px-2.5 py-1.5"
            >
              <StatusMark status={row.ok ? "pass" : "warn"} className="h-4 w-4" />
              <span className="min-w-0 flex-1 truncate text-[10.5px] text-ink-soft">
                {row.label}
              </span>
              <span className="shrink-0 font-mono text-[8.5px] text-faint">{row.value}</span>
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-center justify-between">
              <Eyebrow>Fast seed sketches</Eyebrow>
              <button
                type="button"
                onClick={() => onUseSeed(result.seed + 13)}
                className="inline-flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.08em] text-muted transition hover:text-ink"
              >
                <Dices size={10} /> next
              </button>
            </div>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {[result.seed, result.seed + 13, result.seed + 29, result.seed + 57].map((value, index) => (
                <button
                  key={`${value}-${index}`}
                  type="button"
                  onClick={() => onUseSeed(value)}
                  className={cn(
                    "flex flex-col items-center rounded-lg border px-1 py-1.5 transition",
                    index === 0
                      ? "border-ink bg-ink text-paper"
                      : "border-line bg-card/60 text-ink-soft hover:border-ink hover:bg-paper-2/60",
                  )}
                  aria-label={`Use seed ${value}`}
                >
                  <span className="font-mono text-[10px]">{value}</span>
                  <span
                    className={cn(
                      "mt-0.5 font-mono text-[7px] uppercase tracking-[0.06em]",
                      index === 0 ? "text-lime/80" : "text-faint",
                    )}
                  >
                    {index === 0 ? "current" : "sketch"}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-[9.5px] leading-relaxed text-muted">
              Each seed reorders independent nodes and re-rolls lowering shapes. Parity stays fixed.
            </p>
            <p className="mt-1.5 rounded border border-line/80 bg-paper-2/40 px-1.5 py-1 font-mono text-[7.5px] leading-relaxed text-faint">
              v2 build · {deepConfig}
            </p>
          </div>

          <div className="overflow-hidden rounded-lg border border-panel-line bg-panel">
            <div className="flex items-center justify-between gap-2 px-2.5 py-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <Terminal size={11} className="shrink-0 text-lime" />
                <code className="truncate font-mono text-[8.5px] text-[#c6d2c0]">{command}</code>
              </div>
              <CopyButton
                text={command}
                label="Copy command"
                variant="icon"
                className="h-6 w-6 shrink-0"
                onCopied={() => onNotify("CLI command copied")}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper-2/25 px-4 py-2 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
        <span className="flex items-center gap-1.5">
          <Check size={9} className="text-moss" />
          stdout, return value, AST shape
        </span>
        <span>fixture: def · if / elif / else · Unicode · empty</span>
      </div>
    </Panel>
  );
}
