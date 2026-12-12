import { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  Info,
  ShieldCheck,
  TriangleAlert,
} from "lucide-react";
import type { LoomResult } from "@/lib/types";
import { formatBytes } from "@/lib/format";
import { cn } from "@/utils/cn";
import {
  Badge,
  CodeChrome,
  CodeLines,
  CopyButton,
  Eyebrow,
  GhostButton,
  Panel,
} from "@/components/ui";

const PREVIEW_LIMIT = 14_000;

function StatCell({
  label,
  value,
  hint,
  accent = false,
}: {
  label: string;
  value: string;
  hint: string;
  accent?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-4 px-3.5 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[8.5px] uppercase tracking-[0.11em] text-faint">
          {label}
        </span>
        {accent && <span className="h-1.5 w-1.5 rounded-full bg-[#88aa30]" />}
      </div>
      <div>
        <div className="font-mono text-[19px] font-medium leading-none tracking-[-0.04em] text-ink">
          {value}
        </div>
        <div className="mt-1.5 truncate font-mono text-[8.5px] text-faint">{hint}</div>
      </div>
    </div>
  );
}

function PolicyRow({
  ok,
  title,
  detail,
}: {
  ok: boolean;
  title: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-2">
      <span
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
          ok
            ? "border-[#b6d64c] bg-lime/60 text-ink"
            : "border-[#e5c3a2] bg-[#f9ead9] text-[#8b5a22]",
        )}
      >
        {ok ? <Check size={9} strokeWidth={3} /> : <TriangleAlert size={9} strokeWidth={2.5} />}
      </span>
      <div className="min-w-0">
        <p className="text-[10.5px] font-medium leading-tight text-ink-soft">{title}</p>
        <p className="mt-0.5 truncate font-mono text-[8.5px] text-faint">{detail}</p>
      </div>
    </div>
  );
}

export function OutputPanel({
  result,
  pending,
  checksOn,
  onNotify,
}: {
  result: LoomResult;
  pending: boolean;
  checksOn: boolean;
  onNotify: (message: string) => void;
}) {
  const [showFull, setShowFull] = useState(false);
  const truncated = result.code.length > PREVIEW_LIMIT;
  const displayCode = truncated && !showFull ? result.code.slice(0, PREVIEW_LIMIT) : result.code;
  const fileName = `loom_seed_${String(result.seed).padStart(3, "0")}.py`;

  const download = () => {
    const blob = new Blob([result.code, "\n"], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    onNotify(`${fileName} exported`);
  };

  const clean = result.forbiddenImports === 0 && result.sensitiveHits.length === 0 && result.syntaxOk;

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-paper-2/70 font-mono text-[10px] text-moss">
            03
          </span>
          <div>
            <div className="flex items-center gap-2">
              <Eyebrow>Output</Eyebrow>
              {pending && (
                <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.1em] text-faint">
                  <span className="h-1 w-1 rounded-full bg-moss pulse-dot" />
                  weaving
                </span>
              )}
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-ink">
                Single expression
              </h2>
              <Badge
                tone={!checksOn ? "soft" : clean ? "lime" : "coral"}
                className="px-2 py-0.5 text-[8.5px]"
              >
                {!checksOn ? "checks muted" : clean ? "contract clean" : "review"}
              </Badge>
              <Badge tone="outline" className="px-2 py-0.5 text-[8.5px]">
                {result.options.weaveTier}
              </Badge>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <CopyButton
            text={result.code}
            label="Copy .py"
            variant="light"
            onCopied={() => onNotify("Full expression copied")}
          />
          <GhostButton onClick={download} className="h-[30px] px-2.5 text-[11px]">
            <Download size={12} strokeWidth={1.9} />
            <span className="hidden sm:inline">Download</span>
          </GhostButton>
        </div>
      </div>

      <div className="px-4 pb-4 pt-3.5">
        <div className="overflow-hidden rounded-xl border border-panel-line bg-panel shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
          <CodeChrome
            filename={fileName}
            right={
              <div className="flex items-center gap-1.5">
                <span className="hidden font-mono text-[9px] text-panel-muted sm:inline">
                  {formatBytes(result.stats.bytes)} · one expression
                </span>
                <CopyButton
                  text={result.code}
                  label="Copy expression"
                  variant="icon"
                  onCopied={() => onNotify("Full expression copied")}
                />
              </div>
            }
          />
          <CodeLines code={displayCode} maxHeight={388} wrap showNumbers={false} />
          {truncated && (
            <button
              type="button"
              onClick={() => setShowFull((value) => !value)}
              className="flex w-full items-center justify-center gap-1.5 border-t border-panel-line bg-panel-2 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.08em] text-panel-muted transition hover:text-lime"
            >
              {showFull ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
              {showFull
                ? "Collapse preview"
                : `Previewing ${formatBytes(PREVIEW_LIMIT)} of ${formatBytes(result.stats.bytes)} — show full weave`}
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 overflow-hidden rounded-xl border border-line bg-paper-2/21 sm:grid-cols-4 sm:divide-x sm:divide-line">
          <div className="border-b border-line px-0 sm:border-b-0">
            <StatCell
              label="Expression"
              value={formatBytes(result.stats.bytes)}
              hint={`source ${formatBytes(result.stats.sourceBytes)}`}
            />
          </div>
          <div className="border-b border-l border-line px-0 sm:border-b-0 sm:border-l-0">
            <StatCell
              label="Lambda nodes"
              value={String(result.stats.lambdaCount).padStart(2, "0")}
              hint={`${result.stats.nodeCount} IR nodes`}
            />
          </div>
          <div className="px-0">
            <StatCell
              label="AST depth"
              value={String(result.stats.astDepth)}
              hint={`bracket nesting · guard cap ${result.options.maxDepth}`}
            />
          </div>
          <div className="border-l border-line px-0">
            <StatCell
              label="Parse est."
              value={`${result.stats.parseMs.toFixed(1)} ms`}
              hint={checksOn ? "estimated · structural budget" : "checks disabled"}
              accent={checksOn && result.stats.parseMs < 50}
            />
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-line bg-paper-2/25 p-2 sm:grid-cols-4">
          <div className="rounded-lg border border-line/80 bg-card/70 px-2.5 py-2">
            <div className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-faint">
              Shards · ARX
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-[15px] leading-none text-ink">
                {String(result.shards.length).padStart(2, "0")}
              </span>
              <span className="font-mono text-[8px] text-muted">
                {result.stage.streamsShards ? "streamed" : "single"}
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-line/80 bg-card/70 px-2.5 py-2">
            <div className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-faint">
              MBA glyphs
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-[15px] leading-none text-ink">
                {String(result.mbaExpansions.length).padStart(2, "0")}
              </span>
              <span className="font-mono text-[8px] text-muted">d{result.options.mbaDepth}</span>
            </div>
          </div>
          <div className="rounded-lg border border-line/80 bg-card/70 px-2.5 py-2">
            <div className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-faint">
              Runtime salt
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-[15px] leading-none text-ink">
                {result.integrity.enabled ? String(result.integrity.buildSalt) : "—"}
              </span>
              <span className="font-mono text-[8px] text-muted">
                {result.integrity.guardCount} guards
              </span>
            </div>
          </div>
          <div className="rounded-lg border border-line/80 bg-card/70 px-2.5 py-2">
            <div className="font-mono text-[7.5px] uppercase tracking-[0.09em] text-faint">
              Stack budget
            </div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-mono text-[15px] leading-none text-ink">
                {result.budget.estStack}
              </span>
              <span
                className={cn(
                  "font-mono text-[8px]",
                  result.budget.parserSafe ? "text-moss" : "text-[#9a6329]",
                )}
              >
                /{result.budget.maxEstStack}
              </span>
            </div>
          </div>
        </div>

        {!checksOn && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-paper-2/40 px-3 py-2 font-mono text-[9px] text-muted">
            <Info size={11} className="text-moss" />
            static checks are muted — toggle “checks on” in the top bar to review the contract again.
          </div>
        )}
        <div
          className={cn(
            "mt-3 grid gap-x-4 gap-y-2.5 rounded-xl border border-line bg-card/70 px-3.5 py-3 sm:grid-cols-2",
            !checksOn && "opacity-45",
          )}
        >
          <PolicyRow
            ok={result.forbiddenImports === 0 && result.syntaxOk}
            title="0 import nodes"
            detail={result.syntaxOk ? "balanced single expression" : "bracket review required"}
          />
          <PolicyRow
            ok={result.sensitiveHits.length === 0}
            title={`${result.sensitiveHits.length} plaintext hits`}
            detail={
              result.sensitiveHits.length
                ? result.sensitiveHits.join(" · ")
                : "7 guarded words · scan clear"
            }
          />
          <PolicyRow
            ok={result.mode === "dag-exec" || result.pureFunctionCount > 0}
            title={result.mode === "dag-exec" ? "dict / module ready" : "pure dispatch"}
            detail={
              result.mode === "dag-exec"
                ? "builtins resolved via getattr-or-get"
                : `${result.pureFunctionCount} callable lambdas`
            }
          />
          <PolicyRow
            ok={result.stats.inlineUsed <= result.stats.inlineBudget}
            title={`${result.stats.inlineUsed} / ${result.stats.inlineBudget} inline`}
            detail="use_count = 1 gate"
          />
          <PolicyRow
            ok={!result.integrity.enabled || result.integrity.roundTrip}
            title={
              result.integrity.enabled
                ? `${result.integrity.sources.length} salt source${result.integrity.sources.length === 1 ? "" : "s"}`
                : "classic salt off"
            }
            detail={
              result.integrity.enabled
                ? `guard × key · replay ${result.integrity.roundTrip ? "ok" : "differs"}`
                : "no runtime key coupling"
            }
          />
          <PolicyRow
            ok={result.options.weaveTier === "classic" || result.shards.length > 0}
            title={
              result.options.weaveTier === "classic"
                ? "single-buffer baseline"
                : `${result.shards.length} shard decoder${result.shards.length === 1 ? "" : "s"}`
            }
            detail={
              result.options.weaveTier === "classic"
                ? "v1 byte raw"
                : `${result.budget.comprehensionNodes} scoped generator(s) · no full-buffer dump`
            }
          />
        </div>

        {result.warnings.length > 0 && (
          <div className="mt-3 space-y-1.5 rounded-xl border border-[#e6cfad] bg-[#fbf3e7] px-3 py-2.5">
            {result.warnings.map((warning) => (
              <div key={warning} className="flex items-start gap-2 text-[10.5px] leading-relaxed text-[#7f582b]">
                <Info size={12} className="mt-0.5 shrink-0" />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/80 pt-3">
          <div className="flex items-center gap-2 font-mono text-[9px] text-muted">
            <FileCode2 size={11} className="text-faint" />
            <span>{result.callStyle}</span>
            <span className="text-line-strong">·</span>
            <span>{result.loopStyle}</span>
            <span className="text-line-strong">·</span>
            <span className="text-moss">{result.stats.expansion}× floor ratio</span>
            <span className="text-line-strong">·</span>
            <span>{result.options.weaveTier}</span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
            <ShieldCheck size={10} />
            seed {result.seed} · {result.signature.split("-")[1]}
          </div>
        </div>
      </div>
    </Panel>
  );
}
