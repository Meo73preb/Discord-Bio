import { useRef } from "react";
import {
  ChevronDown,
  Dices,
  GitBranch,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Workflow,
  Layers,
  KeyRound,
  Repeat2,
  Binary,
} from "lucide-react";
import type { Mode, WeaveTier } from "@/lib/types";
import type { PayloadPreset } from "@/data/presets";
import { cn } from "@/utils/cn";
import {
  Badge,
  Eyebrow,
  Panel,
  PrimaryButton,
  Toggle,
} from "@/components/ui";

export function SourcePanel({
  source,
  file,
  presetId,
  presets,
  description,
  tags,
  onChange,
  onPreset,
  onNotify,
}: {
  source: string;
  file: string;
  presetId: string;
  presets: PayloadPreset[];
  description: string;
  tags: string[];
  onChange: (value: string) => void;
  onPreset: (id: string) => void;
  onNotify: (message: string) => void;
}) {
  const gutterRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lines = source.split("\n").length;
  const bytes = new TextEncoder().encode(source).length;
  const preset = presets.find((item) => item.id === presetId);

  const handleTab = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Tab") return;
    event.preventDefault();
    const target = event.currentTarget;
    const start = target.selectionStart;
    const end = target.selectionEnd;
    const next = `${source.slice(0, start)}    ${source.slice(end)}`;
    onChange(next);
    requestAnimationFrame(() => {
      target.selectionStart = start + 4;
      target.selectionEnd = start + 4;
    });
  };

  return (
    <Panel>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-paper-2/70 font-mono text-[10px] text-moss">
            01
          </span>
          <div>
            <Eyebrow>Input</Eyebrow>
            <h2 className="mt-0.5 text-[14px] font-semibold tracking-[-0.01em] text-ink">
              Source payload
            </h2>
          </div>
        </div>
        <div className="relative">
          <select
            value={presetId}
            onChange={(event) => onPreset(event.target.value)}
            aria-label="Payload preset"
            className="max-w-[160px] appearance-none truncate rounded-lg border border-line-strong bg-card py-1.5 pl-2.5 pr-7 text-[11px] font-medium text-ink-soft transition hover:border-ink focus:border-ink"
          >
            {presets.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <ChevronDown
            size={12}
            className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted"
          />
        </div>
      </div>

      <div className="px-4 pb-4 pt-3.5">
        <div className="overflow-hidden rounded-xl border border-panel-line bg-panel shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]">
          <div className="flex items-center justify-between border-b border-panel-line bg-panel-2 px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-[#5b6654]" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#6f7c65]" />
                <span className="h-1.5 w-1.5 rounded-full bg-lime/60" />
              </span>
              <span className="truncate font-mono text-[10.5px] text-[#c8d2c4]">{file}</span>
            </div>
            <span className="font-mono text-[8.5px] uppercase tracking-[0.12em] text-panel-muted">
              python
            </span>
          </div>

          <div className="relative h-[254px] overflow-hidden">
            <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-[42px] border-r border-panel-line/70 bg-panel-2/50" />
            <div className="pointer-events-none absolute inset-y-0 left-0 z-20 w-[42px] overflow-hidden">
              <div
                ref={gutterRef}
                className="px-2 pt-3 text-right font-mono text-[10.5px] leading-[21px] text-[#56614f]"
              >
                {Array.from({ length: Math.max(lines, 14) }, (_, index) => (
                  <div key={index}>{index + 1}</div>
                ))}
              </div>
            </div>
            <textarea
              ref={textareaRef}
              value={source}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleTab}
              onScroll={(event) => {
                if (gutterRef.current) {
                  gutterRef.current.style.transform = `translateY(-${event.currentTarget.scrollTop}px)`;
                }
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Python source payload"
              className="scroll-dark absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent py-3 pl-[52px] pr-3 font-mono text-[11.5px] leading-[21px] tracking-[-0.005em] text-[#d9e2d3] caret-lime outline-none placeholder:text-panel-muted"
              placeholder="# Paste a Python payload here"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-panel-line bg-panel-2/70 px-3 py-2">
            <div className="flex items-center gap-2 font-mono text-[9px] text-panel-muted">
              <span>{lines} lines</span>
              <span className="text-[#3b4638]">·</span>
              <span>{bytes.toLocaleString()} bytes</span>
              <span className="text-[#3b4638]">·</span>
              <span>UTF-8</span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(source);
                onNotify("Source copied to clipboard");
              }}
              className="font-mono text-[9px] uppercase tracking-[0.08em] text-panel-muted transition hover:text-lime"
            >
              copy source
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] leading-relaxed text-muted">
              {description}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {tags.map((tag) => (
                <Badge key={tag} tone="soft" className="px-2 py-0.5 text-[8.5px]">
                  {tag}
                </Badge>
              ))}
            </div>
          </div>
          {preset?.suggestedMode === "pure-lambda" && (
            <span className="mt-1 shrink-0 font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
              pure λ ready
            </span>
          )}
        </div>
      </div>
    </Panel>
  );
}

const TIERS: { id: WeaveTier; label: string; sub: string }[] = [
  { id: "classic", label: "Classic", sub: "v1 glyphs" },
  { id: "mba-entangled", label: "MBA", sub: "entangled" },
  { id: "multi-stage-vm", label: "Stage VM", sub: "chunk loader" },
];

export function ConfigPanel({
  seed,
  maxDepth,
  inlineBudget,
  mode,
  weaveTier,
  mbaDepth,
  shardCount,
  zCombinatorLoop,
  codeIntegritySalt,
  checksOn,
  signature,
  pending,
  inputIsDirty,
  onSeed,
  onMaxDepth,
  onInlineBudget,
  onMode,
  onWeaveTier,
  onMbaDepth,
  onShardCount,
  onZCombinator,
  onIntegritySalt,
  onChecks,
  onWeave,
  onReset,
  onRandomSeed,
}: {
  seed: number;
  maxDepth: number;
  inlineBudget: number;
  mode: Mode;
  weaveTier: WeaveTier;
  mbaDepth: number;
  shardCount: number;
  zCombinatorLoop: boolean;
  codeIntegritySalt: boolean;
  checksOn: boolean;
  signature: string;
  pending: boolean;
  inputIsDirty: boolean;
  onSeed: (seed: number) => void;
  onMaxDepth: (value: number) => void;
  onInlineBudget: (value: number) => void;
  onMode: (mode: Mode) => void;
  onWeaveTier: (tier: WeaveTier) => void;
  onMbaDepth: (value: number) => void;
  onShardCount: (value: number) => void;
  onZCombinator: (value: boolean) => void;
  onIntegritySalt: (value: boolean) => void;
  onChecks: (value: boolean) => void;
  onWeave: () => void;
  onReset: () => void;
  onRandomSeed: () => void;
}) {
  return (
    <Panel>
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-paper-2/70 font-mono text-[10px] text-moss">
            02
          </span>
          <div>
            <Eyebrow>Loom</Eyebrow>
            <h2 className="mt-0.5 text-[14px] font-semibold tracking-[-0.01em] text-ink">
              Configuration
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono text-[9px] uppercase tracking-[0.08em] text-muted transition hover:bg-paper-2 hover:text-ink"
          title="Reset configuration"
        >
          <RotateCcw size={11} />
          reset
        </button>
      </div>

      <div className="space-y-4 px-4 py-4">
        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-ink-soft">
              <Workflow size={12} className="text-muted" />
              Lowering mode
            </label>
            <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
              output contract
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Lowering mode">
            <button
              type="button"
              onClick={() => onMode("dag-exec")}
              aria-pressed={mode === "dag-exec"}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition",
                mode === "dag-exec"
                  ? "border-ink bg-ink text-paper"
                  : "border-line bg-paper-2/40 text-ink-soft hover:border-line-strong",
              )}
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                <GitBranch
                  size={12}
                  className={mode === "dag-exec" ? "text-lime" : "text-moss"}
                />
                DAG · exec
              </span>
              <span
                className={cn(
                  "mt-1 block font-mono text-[8.5px] leading-relaxed",
                  mode === "dag-exec" ? "text-paper/50" : "text-faint",
                )}
              >
                byte weave → namespace
              </span>
            </button>
            <button
              type="button"
              onClick={() => onMode("pure-lambda")}
              aria-pressed={mode === "pure-lambda"}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition",
                mode === "pure-lambda"
                  ? "border-ink bg-ink text-paper"
                  : "border-line bg-paper-2/40 text-ink-soft hover:border-line-strong",
              )}
            >
              <span className="flex items-center gap-1.5 text-[11.5px] font-semibold">
                <Sparkles
                  size={12}
                  className={mode === "pure-lambda" ? "text-lime" : "text-moss"}
                />
                Pure lambda
              </span>
              <span
                className={cn(
                  "mt-1 block font-mono text-[8.5px] leading-relaxed",
                  mode === "pure-lambda" ? "text-paper/50" : "text-faint",
                )}
              >
                dispatch · no execution
              </span>
            </button>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-ink-soft">
              <Layers size={12} className="text-muted" />
              Weave tier
            </label>
            <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
              v2 deep
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Weave tier">
            {TIERS.map((tier) => (
              <button
                key={tier.id}
                type="button"
                onClick={() => onWeaveTier(tier.id)}
                aria-pressed={weaveTier === tier.id}
                className={cn(
                  "rounded-lg border px-1.5 py-2 text-center transition",
                  weaveTier === tier.id
                    ? "border-ink bg-ink text-paper"
                    : "border-line bg-paper-2/40 text-ink-soft hover:border-line-strong",
                )}
              >
                <span className="block text-[10.5px] font-semibold leading-tight">{tier.label}</span>
                <span
                  className={cn(
                    "mt-0.5 block font-mono text-[7.5px] uppercase tracking-[0.05em]",
                    weaveTier === tier.id ? "text-lime/80" : "text-faint",
                  )}
                >
                  {tier.sub}
                </span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 font-mono text-[8px] leading-relaxed text-faint">
            {weaveTier === "classic"
              ? "single buffer · pure number glyphs · baseline"
              : weaveTier === "mba-entangled"
                ? "MBA keys · split handles · chunked ARX shards"
                : "stage-1 loader · streamed shards · runtime salt"}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-paper-2/30 p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Binary size={12} className="text-moss" />
              <span className="text-[11px] font-medium text-ink-soft">Deep weave</span>
            </div>
            <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
              bounded
            </span>
          </div>

          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="mba-depth" className="text-[10px] text-muted">
                MBA depth
              </label>
              <span className="rounded border border-line bg-card/70 px-1.5 py-0.5 font-mono text-[9px] text-moss">
                {mbaDepth} / 3
              </span>
            </div>
            <input
              id="mba-depth"
              type="range"
              min={0}
              max={3}
              step={1}
              value={mbaDepth}
              onChange={(event) => onMbaDepth(Number(event.target.value))}
              aria-label="MBA identity depth"
            />
          </div>

          <div className="mt-2.5">
            <div className="mb-1 flex items-center justify-between">
              <label htmlFor="shard-count" className="text-[10px] text-muted">
                Shard count
              </label>
              <span className="rounded border border-line bg-card/70 px-1.5 py-0.5 font-mono text-[9px] text-moss">
                {shardCount} / 4
              </span>
            </div>
            <input
              id="shard-count"
              type="range"
              min={1}
              max={4}
              step={1}
              value={shardCount}
              onChange={(event) => onShardCount(Number(event.target.value))}
              aria-label="Payload shard count"
            />
          </div>

          <div className="mt-3 space-y-2 border-t border-line/80 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-start gap-1.5">
                <KeyRound size={12} className="mt-0.5 text-moss" />
                <div>
                  <p className="text-[10px] font-medium leading-tight text-ink-soft">
                    Runtime salt
                  </p>
                  <p className="mt-0.5 font-mono text-[7.5px] text-faint">
                    code object → key perturbation
                  </p>
                </div>
              </div>
              <Toggle checked={codeIntegritySalt} onChange={onIntegritySalt} label="Runtime key salt" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-start gap-1.5">
                <Repeat2 size={12} className="mt-0.5 text-moss" />
                <div>
                  <p className="text-[10px] font-medium leading-tight text-ink-soft">
                    Z-combinator
                  </p>
                  <p className="mt-0.5 font-mono text-[7.5px] text-faint">
                    pure λ · recursive shard loop
                  </p>
                </div>
              </div>
              <Toggle
                checked={zCombinatorLoop}
                onChange={onZCombinator}
                label="Z-combinator loop"
              />
            </div>
          </div>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label htmlFor="seed" className="text-[11px] font-medium text-ink-soft">
              Seed
            </label>
            <span className="font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
              shape identity
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <input
                id="seed"
                type="number"
                min={0}
                max={999999}
                value={seed}
                onChange={(event) => onSeed(Number(event.target.value) || 0)}
                className="h-9 w-full rounded-lg border border-line-strong bg-paper-2/40 px-3 font-mono text-[12px] text-ink outline-none transition focus:border-ink focus:bg-card"
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
                int
              </span>
            </div>
            <button
              type="button"
              onClick={onRandomSeed}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line-strong bg-card text-ink-soft transition hover:border-ink hover:bg-paper-2"
              title="Draw a random seed"
              aria-label="Draw a random seed"
            >
              <Dices size={15} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <div className="space-y-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="depth" className="text-[11px] font-medium text-ink-soft">
                Max depth
              </label>
              <span className="rounded border border-line bg-paper-2/60 px-1.5 py-0.5 font-mono text-[9.5px] text-moss">
                {maxDepth} / 8
              </span>
            </div>
            <input
              id="depth"
              type="range"
              disabled={weaveTier !== "classic"}
              min={1}
              max={8}
              step={1}
              value={maxDepth}
              onChange={(event) => onMaxDepth(Number(event.target.value))}
            />
            <p className="mt-1 font-mono text-[8.5px] text-faint">
              {weaveTier === "classic"
                ? "caps glyph nesting + guard recursion"
                : "classic tier only · deep tiers use MBA depth"}
            </p>
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="budget" className="text-[11px] font-medium text-ink-soft">
                Inline budget
              </label>
              <span className="rounded border border-line bg-paper-2/60 px-1.5 py-0.5 font-mono text-[9.5px] text-moss">
                {inlineBudget} / 12
              </span>
            </div>
            <input
              id="budget"
              type="range"
              min={0}
              max={12}
              step={1}
              value={inlineBudget}
              onChange={(event) => onInlineBudget(Number(event.target.value))}
            />
            <p className="mt-1 font-mono text-[8.5px] text-faint">
              inline only when use_count = 1
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-paper-2/35 px-3 py-2.5">
          <div className="flex items-start gap-2">
            <ShieldCheck size={14} className="mt-0.5 text-moss" strokeWidth={1.8} />
            <div>
              <p className="text-[11px] font-medium text-ink">Static checks</p>
              <p className="mt-0.5 font-mono text-[8.5px] text-faint">
                import scan · literal scan · budget
              </p>
            </div>
          </div>
          <Toggle checked={checksOn} onChange={onChecks} label="Toggle static checks" />
        </div>

        <PrimaryButton onClick={onWeave} className="h-11 w-full justify-between px-3.5">
          <span className="flex items-center gap-2">
            <SlidersHorizontal size={14} strokeWidth={2} />
            <span>{pending ? "Working in background…" : "Weave expression"}</span>
            {pending && <span className="h-1.5 w-1.5 rounded-full bg-moss/60 pulse-dot" />}
          </span>
          <span className="rounded border border-ink/25 bg-white/20 px-1.5 py-0.5 font-mono text-[9px] font-medium text-ink/65">
            ⌘↵
          </span>
        </PrimaryButton>

        <div className="flex items-center justify-between font-mono text-[8.5px] text-faint">
          <span className="truncate">sig {signature || "pending"}</span>
          <span className="shrink-0 uppercase tracking-[0.08em]">
            {pending ? "worker running" : inputIsDirty ? "changes pending" : "same seed → same shape"}
          </span>
        </div>
      </div>
    </Panel>
  );
}
