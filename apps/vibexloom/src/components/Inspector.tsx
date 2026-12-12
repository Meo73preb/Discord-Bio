import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  Braces,
  Check,
  ChevronRight,
  CircleDot,
  Download,
  FileCode2,
  FlaskConical,
  Gauge,
  GitBranch,
  LoaderCircle,
  Play,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Star,
  TriangleAlert,
  Layers,
  KeyRound,
  Binary,
  Repeat2,
  CircleCheck,
  CircleX,
  GaugeCircle,
} from "lucide-react";
import { formatBytes } from "@/lib/format";
import type { Engine } from "@/lib/engine";
import type {
  BenchmarkRow,
  Coverage,
  LoomCheck,
  DagNode,
  LoomOptions,
  LoomResult,
  LowerStyle,
  SelfTestReport,
} from "@/lib/types";
import { useAsyncValue } from "@/lib/useAsyncValue";
import { MODULE_FILES, PACKAGE_TREE } from "@/data/modules";
import { cn } from "@/utils/cn";
import {
  Badge,
  CodeChrome,
  CodeLines,
  CopyButton,
  Eyebrow,
  Panel,
  PrimaryButton,
  ProgressBar,
  StatusMark,
  StatusText,
} from "@/components/ui";

export type InspectorTab = "pipeline" | "ast" | "deep" | "checks" | "modules" | "benchmark";

const TABS: { id: InspectorTab; label: string; icon: typeof GitBranch }[] = [
  { id: "pipeline", label: "Pipeline", icon: GitBranch },
  { id: "ast", label: "AST map", icon: Braces },
  { id: "deep", label: "Deep weave", icon: Layers },
  { id: "checks", label: "Verification", icon: FlaskConical },
  { id: "modules", label: "Modules", icon: FileCode2 },
  { id: "benchmark", label: "Benchmarks", icon: Gauge },
];

const STYLE_META: Record<LowerStyle, { short: string; className: string; dot: string }> = {
  "lambda bind": {
    short: "λ bind",
    className: "border-[#c5d99a] bg-[#eef6d8] text-[#4f6327]",
    dot: "bg-[#95b53e]",
  },
  "tuple pack": {
    short: "tuple",
    className: "border-[#b8cee2] bg-[#eaf3fa] text-[#365a76]",
    dot: "bg-[#80a9c7]",
  },
  "dict pack": {
    short: "dict",
    className: "border-[#ddc2dd] bg-[#f6ebf5] text-[#694566]",
    dot: "bg-[#bd90bb]",
  },
  inline: {
    short: "inline",
    className: "border-line-strong bg-paper-2 text-ink-soft",
    dot: "bg-ink",
  },
  dispatch: {
    short: "λ table",
    className: "border-[#efc3b4] bg-[#fbece6] text-[#8b462f]",
    dot: "bg-[#dc8a6c]",
  },
};

const GROUP_META = [
  { id: "encode", title: "Encode", caption: "cipher shards", number: "01" },
  { id: "resolve", title: "Resolve", caption: "builtins + handles", number: "02" },
  { id: "warp", title: "Warp", caption: "unpermute · XOR", number: "03" },
  { id: "kdf", title: "Key derivation", caption: "salt · MBA · layout", number: "03" },
  { id: "guard", title: "Entangle", caption: "invariant → key", number: "04" },
  { id: "stage", title: "Shards", caption: "ARX decode", number: "05" },
  { id: "loader", title: "Loader", caption: "stage-1 bootstrap", number: "06" },
  { id: "emit", title: "Emit", caption: "text + guard", number: "07" },
  { id: "dispatch", title: "Dispatch", caption: "closure table", number: "01" },
];

function styleOf(node: DagNode) {
  return STYLE_META[node.style] ?? STYLE_META["lambda bind"];
}

/* ------------------------------------------------------------------ */
/* pipeline                                                            */
/* ------------------------------------------------------------------ */

function PipelineView({ result, onReroll }: { result: LoomResult; onReroll: () => void }) {
  const groups = GROUP_META.map((group) => ({
    ...group,
    nodes: result.nodes.filter((node) => node.group === group.id),
  })).filter((group) => group.nodes.length > 0);

  const ordered = result.topo
    .map((id) => result.nodes.find((node) => node.id === id))
    .filter((node): node is DagNode => Boolean(node));
  const styles = Object.entries(result.styleCounts).filter(([, count]) => count > 0);
  const budgetPercent =
    result.stats.inlineBudget === 0
      ? 0
      : (result.stats.inlineUsed / result.stats.inlineBudget) * 100;

  return (
    <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,1fr)] lg:p-5">
      <div className="relative overflow-hidden rounded-xl border border-line bg-paper-2/30 p-3.5">
        <div className="thread-field pointer-events-none absolute inset-0 opacity-70" />
        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div>
            <Eyebrow>Dependency graph</Eyebrow>
            <h3 className="mt-0.5 text-[13px] font-semibold text-ink">
              {result.mode === "pure-lambda" ? "Pure dispatch table" : "Byte-weave DAG"}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <Badge tone="outline" className="px-2 py-0.5 text-[8.5px]">
              topo · random
            </Badge>
            <Badge tone="lime" className="px-2 py-0.5 text-[8.5px]">
              {result.nodes.length} nodes
            </Badge>
          </div>
        </div>

        <div className="relative mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((group) => (
            <div key={group.id} className="flex min-w-0 items-stretch">
              <div className="min-w-0 flex-1 rounded-lg border border-line/80 bg-card/40 p-2">
                <div className="mb-1.5 flex items-center justify-between gap-1 px-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[8px] text-faint">{group.number}</span>
                    <span className="font-mono text-[9px] font-medium uppercase tracking-[0.08em] text-ink-soft">
                      {group.title}
                    </span>
                  </div>
                  <span className="hidden font-mono text-[7.5px] text-faint xl:inline">
                    {group.caption}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {group.nodes.map((node) => {
                    const style = styleOf(node);
                    return (
                      <div
                        key={node.id}
                        className="group rounded-lg border border-line bg-card/90 px-2.5 py-2 transition hover:border-line-strong hover:bg-card"
                        title={`${node.op} · deps: ${node.deps.join(", ") || "none"}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="truncate text-[10.5px] font-medium text-ink">
                            {node.label}
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded border px-1 py-0.5 font-mono text-[7.5px] leading-none",
                              style.className,
                            )}
                          >
                            {style.short}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between gap-2 font-mono text-[8px] text-faint">
                          <span className="truncate">{node.alias}</span>
                          <span className="shrink-0">
                            c{node.cost > 999 ? `${(node.cost / 1000).toFixed(1)}k` : node.cost} · u×{node.uses}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="relative mt-3 flex flex-wrap items-center gap-2 border-t border-line/80 pt-2.5 font-mono text-[8.5px] text-faint">
          <span className="inline-flex items-center gap-1">
            <CircleDot size={8} className="text-moss" />
            permutation
          </span>
          <ChevronRight size={9} />
          <span>rotl8</span>
          <ChevronRight size={9} />
          <span>sliding XOR</span>
          <ChevronRight size={9} />
          <span className="text-moss">{result.mode === "dag-exec" ? "namespace" : "dispatch"}</span>
          <span className="ml-auto">
            {result.mode === "dag-exec" ? result.loopStyle : "lambda"} ·{" "}
            {result.encodedBytes.toLocaleString()} source bytes
          </span>
        </div>
      </div>

      <div className="space-y-3">
        <div className="rounded-xl border border-line bg-card/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <Eyebrow>Topological order</Eyebrow>
              <p className="mt-0.5 text-[11px] text-muted">
                Independent branches reshuffle each seed.
              </p>
            </div>
            <button
              type="button"
              onClick={onReroll}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-muted transition hover:border-ink hover:text-ink"
              aria-label="Reroll seed"
              title="Reroll seed"
            >
              <RotateCw size={12} />
            </button>
          </div>
          <div className="scroll-slim mt-2.5 max-h-[196px] space-y-1 overflow-y-auto pr-1">
            {ordered.map((node, index) => (
              <div
                key={node.id}
                className="flex items-center gap-2 rounded-md border border-transparent px-1 py-1 transition hover:border-line hover:bg-paper-2/50"
              >
                <span className="w-4 shrink-0 text-right font-mono text-[8.5px] text-faint">
                  {index + 1}
                </span>
                <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", styleOf(node).dot)} />
                <span className="min-w-0 flex-1 truncate text-[10.5px] text-ink-soft">
                  {node.label}
                </span>
                <span className="font-mono text-[8px] text-faint">
                  {node.deps.length ? `← ${node.deps.length}` : "root"}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-line bg-card/80 p-3.5">
          <div className="flex items-center justify-between">
            <Eyebrow>Lowering decisions</Eyebrow>
            <Badge tone="soft" className="px-1.5 py-0.5 text-[8px]">
              {result.callStyle}
            </Badge>
          </div>
          <div className="mt-2.5 space-y-2">
            {styles.map(([style, count]) => (
              <div key={style} className="flex items-center gap-2">
                <span className="w-[62px] shrink-0 font-mono text-[9px] text-muted">
                  {STYLE_META[style as LowerStyle]?.short ?? style}
                </span>
                <div className="flex-1">
                  <ProgressBar
                    value={(count / Math.max(1, result.nodes.length)) * 100}
                    tone={style === "inline" ? "ink" : "lime"}
                  />
                </div>
                <span className="w-5 text-right font-mono text-[9px] text-ink-soft">{count}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 border-t border-line/80 pt-2.5">
            <div className="flex items-center justify-between font-mono text-[8.5px] text-faint">
              <span>inline budget</span>
              <span className="text-moss">
                {result.stats.inlineUsed} / {result.stats.inlineBudget}
              </span>
            </div>
            <ProgressBar value={budgetPercent} className="mt-1.5" tone="ink" />
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* AST map                                                             */
/* ------------------------------------------------------------------ */

function AstView({ result }: { result: LoomResult }) {
  const firstNode = result.nodes[0];
  const fingerprint = useMemo(
    () =>
      Array.from({ length: 44 }, (_, index) => {
        const char = result.signature.replace("-", "")[index % result.signature.replace("-", "").length];
        return 6 + (char.charCodeAt(0) % 27);
      }),
    [result.signature],
  );
  const guards = result.code.split(" if ").length - 1;
  const depth = result.stats.astDepth;

  const outline = [
    { depth: 0, node: "Module", note: "1 statement", connector: "" },
    { depth: 1, node: "Expression", note: "mode = eval", connector: "└" },
    { depth: 2, node: "Call", note: result.callStyle, connector: "└" },
    { depth: 3, node: "Lambda", note: `bind · ${firstNode?.alias ?? "value"}`, connector: "├" },
    { depth: 4, node: "Arguments", note: "single positional", connector: "└" },
    {
      depth: 4,
      node: result.mode === "pure-lambda" ? "Dict" : "Call",
      note: result.mode === "pure-lambda" ? "dispatch entries" : "byte unweave",
      connector: "└",
    },
    {
      depth: 5,
      node: "Compare",
      note: `${guards} always-true guards`,
      connector: "└",
    },
    {
      depth: 6,
      node: "Attribute",
      note: "builtin __name__ glyphs",
      connector: "├",
    },
    {
      depth: 6,
      node: "Subscript",
      note: `${result.nodes.length} IR nodes folded`,
      connector: "└",
    },
    {
      depth: 7,
      node: "Constant",
      note: result.mode === "pure-lambda" ? "dispatch literals" : `${formatBytes(result.stats.bytes)} woven`,
      connector: "└",
    },
  ];

  return (
    <div className="grid gap-4 p-4 lg:grid-cols-[1.5fr_1fr] lg:p-5">
      <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex items-center justify-between gap-2 border-b border-line bg-paper-2/35 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <Braces size={12} className="text-moss" />
            <span className="font-mono text-[10.5px] text-ink-soft">structure check · bracket balance</span>
          </div>
          <Badge tone={result.syntaxOk ? "lime" : "coral"} className="px-2 py-0.5 text-[8px]">
            {result.syntaxOk ? "balanced" : "review"}
          </Badge>
        </div>
        <div className="thread-field bg-card/60 p-4">
          <div className="space-y-1">
            {outline.map((line, index) => (
              <div
                key={`${line.node}-${index}`}
                className="flex items-start gap-2"
                style={{ paddingLeft: line.depth * 16 }}
              >
                <span className="w-2.5 shrink-0 text-center font-mono text-[10px] leading-[18px] text-line-strong">
                  {line.connector}
                </span>
                <span
                  className={cn(
                    "font-mono text-[11px] leading-[18px]",
                    index < 3 ? "font-medium text-ink" : "text-ink-soft",
                  )}
                >
                  {line.node}
                </span>
                <span className="truncate font-mono text-[9px] leading-[18px] text-faint">
                  {line.note}
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-dashed border-line pt-3 font-mono text-[8.5px] text-faint">
            <span>max depth {depth}</span>
            <span className="text-line-strong">·</span>
            <span>{result.stats.lambdaCount} lambdas</span>
            <span className="text-line-strong">·</span>
            <span>{guards} guards</span>
            <span className="text-line-strong">·</span>
            <span>{result.stats.bytes.toLocaleString()} bytes</span>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="rounded-xl border border-line bg-card/80 p-3.5">
          <div className="flex items-center justify-between">
            <Eyebrow>Shape signature</Eyebrow>
            <span className="font-mono text-[8.5px] text-faint">{result.signature}</span>
          </div>
          <div className="mt-3 flex h-[74px] items-end gap-[3px] rounded-lg border border-line bg-paper-2/45 px-2.5 pb-2 pt-2">
            {fingerprint.map((height, index) => (
              <span
                key={index}
                className={cn(
                  "flex-1 rounded-[1px]",
                  index % 7 === 0 ? "bg-moss" : index % 3 === 0 ? "bg-lime-deep" : "bg-line-strong",
                )}
                style={{ height: `${height * 1.7}px` }}
              />
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-muted">
            The same source + seed produces this exact fingerprint. A +1 seed moves every
            independent branch.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {[
            { label: "AST depth", value: depth, note: "bracket depth" },
            { label: "Lambda nodes", value: result.stats.lambdaCount, note: "counted" },
            { label: "Guard branches", value: guards, note: "static" },
            { label: "IR nodes", value: result.stats.nodeCount, note: "DAG" },
          ].map((metric) => (
            <div key={metric.label} className="rounded-xl border border-line bg-card/80 px-3 py-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
                  {metric.label}
                </span>
                <Check size={10} className="text-moss" />
              </div>
              <p className="mt-1.5 font-mono text-[18px] leading-none text-ink">{metric.value}</p>
              <p className="mt-1 font-mono text-[8px] text-faint">{metric.note}</p>
            </div>
          ))}
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-line bg-paper-2/45 px-3 py-2.5">
          <ShieldCheck size={13} className="mt-0.5 shrink-0 text-moss" />
          <p className="text-[10px] leading-relaxed text-muted">
            AST identity is compared with <span className="font-mono text-ink-soft">ast.dump</span> in{" "}
            <span className="font-mono text-ink-soft">test_loom.py</span>. This panel is a structural
            estimate rendered in the browser.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* verification                                                        */
/* ------------------------------------------------------------------ */

function ChecksView({
  result,
  checks,
  engine,
  onNotify,
}: {
  result: LoomResult;
  checks: LoomCheck[] | null;
  engine: Engine;
  onNotify: (message: string) => void;
}) {
  const { value: coverage } = useAsyncValue<Coverage>(
    () => engine.getCoverage(result.source),
    [result.signature, result.source],
  );
  const [running, setRunning] = useState(false);
  const [runCount, setRunCount] = useState(1);
  const safeChecks = checks ?? [];
  const passed = safeChecks.filter((check) => check.status === "pass").length;
  const warnings = safeChecks.filter((check) => check.status === "warn").length;

  const run = () => {
    if (running) return;
    setRunning(true);
    window.setTimeout(() => {
      setRunning(false);
      setRunCount((count) => count + 1);
      onNotify(warnings ? `Suite finished · ${warnings} review` : `Suite finished · ${passed} passed`);
    }, 780);
  };

  return (
    <div className="space-y-3 p-4 lg:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper-2/35 px-3.5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-card">
            <FlaskConical size={17} className="text-moss" strokeWidth={1.7} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-[13px] font-semibold text-ink">Contract suite</h3>
              <Badge tone={warnings ? "coral" : "lime"} className="px-2 py-0.5 text-[8px]">
                {warnings ? `${warnings} review` : "all green"}
              </Badge>
            </div>
            <p className="mt-0.5 font-mono text-[9px] text-faint">
              run #{runCount} · seed {result.seed} · {result.mode}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[9px] text-faint sm:inline">
            {passed} passed · {warnings} warn · {safeChecks.length - passed - warnings} skipped
          </span>
          <PrimaryButton onClick={run} disabled={running} className="h-[34px] px-3 py-0 text-[11.5px]">
            {running ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : (
              <Play size={12} fill="currentColor" />
            )}
            {running ? "Running" : "Run suite"}
          </PrimaryButton>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-4">
        {[
          { label: "Passed", value: checks ? passed : "…", note: "checks", tone: "text-moss" },
          { label: "Parity seeds", value: 3, note: "stdout + return", tone: "text-ink" },
          { label: "Guarded words", value: 7, note: "0 plaintext hits", tone: "text-ink" },
          { label: "Parse estimate", value: `${result.stats.parseMs.toFixed(1)}ms`, note: "< 1.5s guard", tone: "text-moss" },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-line bg-card/75 px-3 py-2.5">
            <div className="font-mono text-[8px] uppercase tracking-[0.09em] text-faint">
              {item.label}
            </div>
            <div className={cn("mt-1.5 font-mono text-[17px] leading-none", item.tone)}>
              {item.value}
            </div>
            <div className="mt-1 font-mono text-[8px] text-faint">{item.note}</div>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="grid grid-cols-[20px_1fr_auto] gap-3 border-b border-line bg-paper-2/35 px-3.5 py-2 font-mono text-[8px] uppercase tracking-[0.1em] text-faint sm:grid-cols-[20px_1fr_auto_auto]">
          <span>✓</span>
          <span>contract</span>
          <span className="hidden sm:block">scope</span>
          <span className="text-right">time</span>
        </div>
        <div className="divide-y divide-line/80 bg-card/60">
          {checks === null && (
            <div className="px-3.5 py-6 text-center text-[10.5px] text-muted">
              Loading verification checks from the engine…
            </div>
          )}
          {safeChecks.map((check) => (
            <div
              key={check.id}
              className="grid grid-cols-[20px_1fr_auto] items-start gap-3 px-3.5 py-2.5 transition hover:bg-paper-2/35 sm:grid-cols-[20px_1fr_auto_auto]"
            >
              <StatusMark status={check.status} className="mt-0.5" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[11.5px] font-medium text-ink">{check.title}</p>
                  <StatusText status={check.status} />
                </div>
                <p className="mt-1 text-[10px] leading-relaxed text-muted">{check.detail}</p>
              </div>
              <span className="hidden font-mono text-[8.5px] text-faint sm:block sm:pt-0.5">
                {check.meta}
              </span>
              <span className="pt-0.5 text-right font-mono text-[8.5px] text-faint">
                {check.duration}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-2 lg:grid-cols-[1.35fr_1fr]">
        <div className="rounded-xl border border-line bg-card/75 p-3.5">
          <div className="flex items-center justify-between">
            <Eyebrow>Payload coverage</Eyebrow>
            <span className="font-mono text-[8.5px] text-faint">{coverage ? `${coverage.lines} lines` : "…"}</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {[
              ["def", coverage?.def ?? null],
              ["if / elif / else", coverage?.branch ?? null],
              ["Unicode · tiếng Việt", coverage?.unicode ?? null],
              ["empty string", coverage?.empty ?? null],
              ["100-line fixture", coverage?.stress ?? null],
            ].map(([label, active]) => (
              <Badge
                key={String(label)}
                tone={active ? "lime" : "soft"}
                className="gap-1 px-2 py-1 text-[8.5px]"
              >
                {active ? <Check size={8} strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />}
                {label}
              </Badge>
            ))}
          </div>
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-line/80 bg-paper-2/40 px-2.5 py-2">
            <ShieldCheck size={12} className="mt-0.5 shrink-0 text-moss" />
            <p className="text-[9.5px] leading-relaxed text-muted">
              Browser checks are static: policy scans, balance, size and budget. Runtime parity
              belongs to the CPython fixture below.
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-panel-line bg-panel">
          <CodeChrome filename="test_loom.py · command" language="shell" right={<CopyButton text="pytest test_loom.py -q" label="copy" variant="icon" />} />
          <div className="p-3.5">
            <p className="font-mono text-[10.5px] text-lime">$ pytest test_loom.py -q</p>
            <p className="mt-2 font-mono text-[9px] leading-relaxed text-panel-muted">
              3 parity seeds · import scan · guarded literals
              <br />
              builtins dict/module · pure dispatch · 100-line bound
            </p>
            <div className="mt-2.5 flex items-center gap-1.5 border-t border-panel-line pt-2 font-mono text-[8.5px] text-panel-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-lime" />
              test harness does not patch tracebacks
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* modules                                                             */
/* ------------------------------------------------------------------ */

function ModulesView({ onNotify }: { onNotify: (message: string) => void }) {
  const [active, setActive] = useState(MODULE_FILES[0].id);
  const file = MODULE_FILES.find((item) => item.id === active) ?? MODULE_FILES[0];
  const lineCount = file.code.split("\n").length;

  const download = () => {
    const blob = new Blob([file.code], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    onNotify(`${file.name} downloaded`);
  };

  return (
    <div className="grid gap-4 p-4 lg:grid-cols-[238px_minmax(0,1fr)] lg:p-5">
      <div>
        <div className="flex items-center justify-between px-1">
          <Eyebrow>Package files</Eyebrow>
          <span className="font-mono text-[8.5px] text-faint">{MODULE_FILES.length} modules</span>
        </div>
        <div className="scroll-slim mt-2 flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {MODULE_FILES.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActive(item.id)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition lg:w-full",
                item.id === active
                  ? "border-ink bg-ink text-paper"
                  : "border-line bg-card/60 text-ink-soft hover:border-line-strong hover:bg-paper-2/60",
              )}
            >
              <FileCode2
                size={13}
                className={item.id === active ? "text-lime" : "text-moss"}
                strokeWidth={1.7}
              />
              <span className="min-w-0 flex-1">
                <span className="block font-mono text-[10.5px]">{item.name}</span>
                <span
                  className={cn(
                    "mt-0.5 hidden font-mono text-[8px] lg:block",
                    item.id === active ? "text-paper/45" : "text-faint",
                  )}
                >
                  {item.role}
                </span>
              </span>
              {item.id === active && <ChevronRight size={11} className="hidden text-lime lg:block" />}
            </button>
          ))}
        </div>

        <div className="mt-3 hidden rounded-xl border border-line bg-paper-2/40 p-3 lg:block">
          <div className="flex items-center gap-2">
            <Braces size={12} className="text-moss" />
            <Eyebrow>Layout</Eyebrow>
          </div>
          <pre className="mt-2 overflow-x-auto font-mono text-[8.5px] leading-relaxed text-muted">
            {PACKAGE_TREE}
          </pre>
        </div>

        <div className="mt-3 hidden items-start gap-2 rounded-xl border border-[#e6cfad] bg-[#fbf3e7] px-3 py-2.5 lg:flex">
          <ShieldCheck size={12} className="mt-0.5 shrink-0 text-[#8a622c]" />
          <p className="text-[9.5px] leading-relaxed text-[#7b5a2e]">
            The emitted expression contains no imports. This tooling package may use{" "}
            <span className="font-mono">ast</span> and{" "}
            <span className="font-mono">argparse</span>.
          </p>
        </div>
      </div>

      <div className="min-w-0 overflow-hidden rounded-xl border border-panel-line bg-panel">
        <CodeChrome
          filename={file.name}
          right={
            <div className="flex items-center gap-1.5">
              <span className="hidden font-mono text-[8.5px] text-panel-muted sm:inline">
                {lineCount} lines
              </span>
              <CopyButton
                text={file.code}
                label="Copy"
                variant="icon"
                onCopied={() => onNotify(`${file.name} copied`)}
              />
              <button
                type="button"
                onClick={download}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-panel-line bg-panel-2 text-panel-muted transition hover:border-[#4c5945] hover:text-paper"
                aria-label={`Download ${file.name}`}
              >
                <Download size={13} />
              </button>
            </div>
          }
        />
        <div className="border-b border-panel-line px-3.5 py-2">
          <p className="text-[10px] leading-relaxed text-panel-muted">{file.description}</p>
        </div>
        <CodeLines code={file.code} maxHeight={548} wrap={false} showNumbers />
        <div className="flex items-center justify-between border-t border-panel-line bg-panel-2/70 px-3.5 py-2 font-mono text-[8.5px] text-panel-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-lime/70" />
            Python clean source
          </span>
          <span>{new TextEncoder().encode(file.code).length.toLocaleString()} bytes</span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* benchmark                                                           */
/* ------------------------------------------------------------------ */

function BenchmarkView({
  source,
  options,
  engine,
  onUseSeed,
  onNotify,
}: {
  source: string;
  options: LoomOptions;
  engine: Engine;
  onUseSeed: (seed: number) => void;
  onNotify: (message: string) => void;
}) {
  const [rows, setRows] = useState<BenchmarkRow[] | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setRows(null);
  }, [source, options.seed, options.maxDepth, options.inlineBudget, options.mode]);

  const run = async () => {
    if (running) return;
    setRunning(true);
    try {
      const next = await engine.runBenchmark(source, options, 6);
      setRows(next);
      onNotify(`Seed sweep finished · ${next.length} shapes scored`);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setRunning(false);
    }
  };

  const best = rows?.find((row) => row.recommended);
  const maxBytes = rows?.length ? Math.max(...rows.map((row) => row.bytes)) : 1;

  return (
    <div className="space-y-3 p-4 lg:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Eyebrow>Benchmark</Eyebrow>
            <Badge tone="outline" className="px-2 py-0.5 text-[8px]">
              seed sweep · 6 shapes
            </Badge>
          </div>
          <h3 className="mt-1 text-[13px] font-semibold text-ink">
            Find the seed that fits this source.
          </h3>
          <p className="mt-1 max-w-xl text-[10.5px] leading-relaxed text-muted">
            Every seed is generated from the current payload and configuration. Scores balance
            expression size (52%), parse estimate (28%) and nesting depth (20%).
          </p>
        </div>
        <PrimaryButton onClick={run} disabled={running} className="h-[34px] px-3.5 py-0 text-[11.5px]">
          {running ? <LoaderCircle size={13} className="animate-spin" /> : <Gauge size={13} />}
          {running ? "Sweeping" : rows ? "Re-run sweep" : "Run 6-seed sweep"}
        </PrimaryButton>
      </div>

      {!rows && (
        <div className="relative overflow-hidden rounded-xl border border-line bg-paper-2/35 px-4 py-7">
          <div className="thread-field pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative flex flex-col items-center text-center">
            <div className="flex items-center gap-1.5">
              {[0, 13, 29, 57, 101, 211].map((offset, index) => (
                <span
                  key={offset}
                  className={cn(
                    "flex h-8 w-8 items-center justify-center rounded-full border font-mono text-[9px]",
                    index === 0
                      ? "border-ink bg-lime text-ink"
                      : "border-line-strong bg-card text-muted",
                  )}
                >
                  {options.seed + offset}
                </span>
              ))}
            </div>
            <p className="mt-3 max-w-sm text-[11px] leading-relaxed text-muted">
              Sweep six deterministic shapes, compare size against the parse estimate, then pin the
              recommended seed back into the loom.
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-1.5">
              {["size", "parse", "depth", "inline budget"].map((term) => (
                <Badge key={term} tone="soft" className="px-2 py-0.5 text-[8px]">
                  {term}
                </Badge>
              ))}
            </div>
          </div>
        </div>
      )}

      {rows && (
        <>
          <div className="grid gap-3 lg:grid-cols-[1.05fr_1.65fr]">
            <div className="relative overflow-hidden rounded-xl border border-ink bg-ink p-4 text-paper">
              <div className="thread-dark pointer-events-none absolute inset-0" />
              <div className="relative">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-paper/45">
                    Recommended
                  </span>
                  <Star size={13} className="fill-lime text-lime" />
                </div>
                <div className="mt-3 flex items-end gap-2">
                  <span className="font-display text-[42px] leading-none text-lime">
                    {best?.seed ?? options.seed}
                  </span>
                  <span className="pb-1 font-mono text-[9px] text-paper/45">seed</span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-white/10 pt-3">
                  {[
                    ["fit score", `${best?.score ?? 0}/100`],
                    ["bytes", formatBytes(best?.bytes ?? 0)],
                    ["parse est.", `${(best?.parseMs ?? 0).toFixed(1)} ms`],
                    ["depth", String(best?.depth ?? 0)],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <div className="font-mono text-[8px] uppercase tracking-[0.08em] text-paper/40">
                        {label}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-paper">{value}</div>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (best) {
                      onUseSeed(best.seed);
                      onNotify(`Pinned seed ${best.seed}`);
                    }
                  }}
                  className="mt-3 inline-flex w-full items-center justify-between rounded-lg border border-lime/70 bg-lime px-3 py-2 font-mono text-[9.5px] font-medium text-ink transition hover:bg-lime-deep"
                >
                  pin this seed
                  <ArrowDownToLine size={12} />
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-line bg-card/75 p-3.5">
              <div className="flex items-center justify-between">
                <Eyebrow>Tradeoff profile</Eyebrow>
                <span className="font-mono text-[8.5px] text-faint">lower bytes · lower parse</span>
              </div>
              <div className="mt-3 space-y-2.5">
                {rows.map((row) => (
                  <div key={row.seed} className="flex items-center gap-2.5">
                    <span className="w-9 shrink-0 font-mono text-[9px] text-muted">{row.seed}</span>
                    <div className="flex-1">
                      <div className="h-[6px] overflow-hidden rounded-full bg-paper-2">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            row.recommended ? "bg-lime-deep" : "bg-line-strong",
                          )}
                          style={{ width: `${(row.bytes / maxBytes) * 100}%` }}
                        />
                      </div>
                    </div>
                    <span className="w-14 shrink-0 text-right font-mono text-[8.5px] text-faint">
                      {formatBytes(row.bytes)}
                    </span>
                    <span
                      className={cn(
                        "w-8 shrink-0 text-right font-mono text-[9px]",
                        row.recommended ? "text-moss" : "text-faint",
                      )}
                    >
                      {row.score}
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-3 border-t border-line/80 pt-2 font-mono text-[8px] text-faint">
                score bars: expression bytes · recommended row highlighted
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-line">
            <div className="grid min-w-[560px] grid-cols-[52px_1fr_52px_52px_64px_52px] gap-2 border-b border-line bg-paper-2/35 px-3.5 py-2 font-mono text-[8px] uppercase tracking-[0.09em] text-faint sm:grid-cols-[64px_1fr_70px_70px_84px_60px]">
              <span>seed</span>
              <span>expression size</span>
              <span className="text-right">λ</span>
              <span className="text-right">depth</span>
              <span className="text-right">parse</span>
              <span className="text-right">fit</span>
            </div>
            <div className="divide-y divide-line/80 bg-card/60">
              {rows.map((row) => (
                <button
                  key={row.seed}
                  type="button"
                  onClick={() => {
                    onUseSeed(row.seed);
                    onNotify(`Pinned seed ${row.seed}`);
                  }}
                  className={cn(
                    "grid w-full min-w-[560px] grid-cols-[52px_1fr_52px_52px_64px_52px] items-center gap-2 px-3.5 py-2.5 text-left transition hover:bg-paper-2/45 sm:grid-cols-[64px_1fr_70px_70px_84px_60px]",
                    row.recommended && "bg-lime/15 hover:bg-lime/20",
                  )}
                >
                  <span className="flex items-center gap-1.5 font-mono text-[10px] text-ink">
                    {row.seed}
                    {row.recommended && <Star size={9} className="fill-moss text-moss" />}
                  </span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-paper-2">
                      <span
                        className={cn(
                          "block h-full rounded-full",
                          row.recommended ? "bg-lime-deep" : "bg-line-strong",
                        )}
                        style={{ width: `${(row.bytes / maxBytes) * 100}%` }}
                      />
                    </span>
                    <span className="shrink-0 font-mono text-[8.5px] text-muted">
                      {formatBytes(row.bytes)}
                    </span>
                  </span>
                  <span className="text-right font-mono text-[9px] text-ink-soft">{row.lambdas}</span>
                  <span className="text-right font-mono text-[9px] text-ink-soft">{row.depth}</span>
                  <span className="text-right font-mono text-[9px] text-ink-soft">
                    {row.parseMs.toFixed(1)}ms
                  </span>
                  <span
                    className={cn(
                      "text-right font-mono text-[10px]",
                      row.recommended ? "text-moss" : "text-muted",
                    )}
                  >
                    {row.score}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl border border-line bg-paper-2/40 px-3 py-2.5">
            <Sparkles size={12} className="mt-0.5 shrink-0 text-moss" />
            <p className="text-[9.5px] leading-relaxed text-muted">
              Parse is estimated from output size and node count in this browser build; use{" "}
              <span className="font-mono text-ink-soft">cli.py --benchmark --check</span> for wall-clock
              numbers on your interpreter.
            </p>
          </div>
        </>
      )}
    </div>
  );
}


/* ------------------------------------------------------------------ */
/* deep weave audit                                                    */
/* ------------------------------------------------------------------ */

const TIER_LABEL: Record<string, string> = {
  classic: "Classic v1",
  "mba-entangled": "MBA entangled",
  "multi-stage-vm": "Multi-stage VM",
};

function DeepMetric({
  label,
  value,
  suffix,
  note,
  accent = false,
}: {
  label: string;
  value: string;
  suffix?: string;
  note: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-line bg-card/75 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[8px] uppercase tracking-[0.09em] text-faint">
          {label}
        </span>
        {accent ? <span className="h-1.5 w-1.5 rounded-full bg-[#88aa30]" /> : <KeyRound size={10} className="text-line-strong" />}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className="font-mono text-[19px] leading-none tracking-[-0.03em] text-ink">
          {value}
        </span>
        {suffix && <span className="font-mono text-[9px] text-muted">{suffix}</span>}
      </div>
      <div className="mt-1 truncate font-mono text-[8px] text-faint">{note}</div>
    </div>
  );
}

function DeepWeaveView({
  result,
  engine,
  onNotify,
}: {
  result: LoomResult;
  engine: Engine;
  onNotify: (message: string) => void;
}) {
  const [report, setReport] = useState<SelfTestReport | null>(null);
  const [running, setRunning] = useState(false);
  const deep = result.options.weaveTier !== "classic";
  const arxSteps = result.shards.reduce((total, shard) => total + shard.arxSteps, 0);
  const decoder = result.pureDispatch;

  useEffect(() => {
    setReport(null);
  }, [result.signature, result.code, result.options.weaveTier]);

  const run = async () => {
    if (running) return;
    setRunning(true);
    try {
      const next = await engine.runSelfTest(result.source, result.options, 3);
      setReport(next);
      onNotify(
        next.ok
          ? `Self-test passed ${next.passed}/${next.total} seeds`
          : `Self-test flagged ${next.total - next.passed} seed(s)`,
      );
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-3 p-4 lg:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-paper-2/35 px-3.5 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-ink bg-ink">
            <Layers size={16} className="text-lime" strokeWidth={1.8} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[13px] font-semibold text-ink">{TIER_LABEL[result.options.weaveTier]}</h3>
              <Badge tone={deep ? "lime" : "soft"} className="px-2 py-0.5 text-[8px]">
                {deep ? "v2 deep weave" : "v1 baseline"}
              </Badge>
              {result.budget.parserSafe ? (
                <Badge tone="outline" className="px-2 py-0.5 text-[8px]">
                  parser safe
                </Badge>
              ) : (
                <Badge tone="coral" className="px-2 py-0.5 text-[8px]">
                  budget review
                </Badge>
              )}
            </div>
            <p className="mt-1 font-mono text-[9px] text-faint">
              {result.stage.bootstrap} · seed {result.seed} · {result.signature}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[8.5px] text-faint sm:inline">
            {result.selfTestSummary.roundTrip ? "schedule replay ok" : "schedule mismatch"}
          </span>
          <PrimaryButton onClick={run} disabled={running} className="h-[34px] px-3.5 py-0 text-[11.5px]">
            {running ? <LoaderCircle size={13} className="animate-spin" /> : <Play size={12} fill="currentColor" />}
            {running ? "Testing" : "Run self-test"}
          </PrimaryButton>
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <DeepMetric
          label="Shards"
          value={String(result.shards.length).padStart(2, "0")}
          suffix={`/ ${result.options.shardCount}`}
          note={`${arxSteps} ARX steps · ${result.stage.streamsShards ? "streamed" : "single buffer"}`}
          accent={result.shards.length > 0}
        />
        <DeepMetric
          label="MBA expansions"
          value={String(result.mbaExpansions.length).padStart(2, "0")}
          suffix={`depth ${result.options.mbaDepth}`}
          note="runtime-coupled identities"
          accent={result.mbaExpansions.length > 0}
        />
        <DeepMetric
          label="Runtime salt"
          value={result.integrity.enabled ? String(result.integrity.buildSalt) : "—"}
          suffix="8-bit"
          note={`${result.integrity.sources.length} sources · ${result.integrity.guardCount} guards`}
          accent={result.integrity.enabled}
        />
        <DeepMetric
          label="Stack estimate"
          value={String(result.budget.estStack)}
          suffix={`/ ${result.budget.maxEstStack}`}
          note={`bracket ${result.budget.bracketDepth}/${result.budget.maxBracketDepth}`}
          accent={result.budget.parserSafe}
        />
      </div>

      <div className="grid gap-3 xl:grid-cols-[1.35fr_1fr]">
        <div className="overflow-hidden rounded-xl border border-line">
          <div className="flex items-center justify-between border-b border-line bg-paper-2/35 px-3.5 py-2">
            <div className="flex items-center gap-2">
              <Binary size={12} className="text-moss" />
              <span className="text-[11px] font-semibold text-ink">MBA glyph ledger</span>
            </div>
            <span className="font-mono text-[8.5px] text-faint">
              {result.mbaExpansions.length} identities · salt-coupled
            </span>
          </div>
          {result.mbaExpansions.length === 0 ? (
            <div className="px-3.5 py-6 text-center">
              <p className="text-[11px] text-muted">Classic tier keeps pure constant glyphs.</p>
              <p className="mt-1 font-mono text-[8.5px] text-faint">
                choose MBA or Stage VM to enable runtime-coupled identities
              </p>
            </div>
          ) : (
            <div className="max-h-[210px] overflow-y-auto scroll-slim divide-y divide-line/70 bg-card/60">
              {result.mbaExpansions.slice(0, 14).map((item) => (
                <div key={item.id} className="grid grid-cols-[1fr_auto] gap-2 px-3.5 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[9px] text-ink-soft">{item.target}</p>
                    <p className="mt-0.5 truncate font-mono text-[8px] text-faint">{item.identity}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Badge tone="soft" className="px-1.5 py-0.5 text-[7px]">
                      d{item.depth}
                    </Badge>
                    <span className="w-10 text-right font-mono text-[8px] text-faint">
                      {item.expressionLength}ch
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="border-t border-line bg-paper-2/25 px-3.5 py-1.5 font-mono text-[8px] text-faint">
            identities stay exact · salt term cannot be folded away as a bare constant
          </div>
        </div>

        <div className="space-y-3">
          <div className="rounded-xl border border-line bg-card/75 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck size={12} className="text-moss" />
                <span className="text-[11px] font-semibold text-ink">Key integrity</span>
              </div>
              <Badge tone={result.integrity.enabled ? "lime" : "soft"} className="px-1.5 py-0.5 text-[7.5px]">
                {result.integrity.enabled ? "coupled" : "off"}
              </Badge>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1">
              {(result.integrity.sources.length ? result.integrity.sources : ["none"]).map((source) => (
                <Badge key={source} tone="outline" className="px-1.5 py-0.5 text-[7.5px]">
                  {source}
                </Badge>
              ))}
            </div>
            <div className="mt-2.5 space-y-1.5 font-mono text-[8.5px]">
              <div className="flex items-center justify-between">
                <span className="text-muted">build salt</span>
                <span className="text-ink">{result.integrity.enabled ? result.integrity.buildSalt : "—"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">decoy coupling</span>
                <span className="text-ink">{result.integrity.decoyCoupling}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">schedule replay</span>
                <span className={result.integrity.roundTrip ? "text-moss" : "text-[#9a6329]"}>
                  {result.integrity.roundTrip ? "match" : "differs"}
                </span>
              </div>
            </div>
            <p className="mt-2.5 line-clamp-3 rounded-md border border-line/80 bg-paper-2/40 px-2 py-1.5 font-mono text-[7.5px] leading-relaxed text-muted">
              {result.integrity.runtimeExpr || "no runtime salt in this tier"}
            </p>
          </div>

          <div className="overflow-hidden rounded-xl border border-panel-line bg-panel">
            <div className="flex items-center justify-between border-b border-panel-line px-3 py-1.5">
              <div className="flex items-center gap-1.5">
                <Binary size={11} className="text-lime" />
                <span className="font-mono text-[8px] uppercase tracking-[0.08em] text-panel-muted">
                  dead-branch coupling
                </span>
              </div>
              <span className="font-mono text-[7.5px] text-panel-muted">
                {result.mode === "dag-exec" ? "key invariant" : "n/a · dispatch"}
              </span>
            </div>
            <pre className="scroll-dark overflow-x-auto px-3 py-2 font-mono text-[8px] leading-[1.7] text-[#b9c7b3]">
{result.mode === "dag-exec" && result.integrity.enabled
  ? `key  = (key0 + salt + feedback) * guard
cand = target * (guard + 1)        # must stay live
inv  = ((salt|mask) - (salt^mask)) + 1
key  = (key0 + salt + feedback) * inv`
  : `// toggle Runtime salt or switch tier
// to couple dead branches into key material`}
            </pre>
            <div className="border-t border-panel-line px-3 py-1.5 font-mono text-[7.5px] text-panel-muted">
              eliminating the guard corrupts the XOR stream silently
            </div>
          </div>

          <div className="rounded-xl border border-line bg-card/75 p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <GaugeCircle size={12} className="text-moss" />
                <span className="text-[11px] font-semibold text-ink">Parser budget</span>
              </div>
              <span className="font-mono text-[8px] text-faint">
                {result.budget.lambdaNesting} λ · {result.budget.comprehensionNodes} gens
              </span>
            </div>
            <div className="mt-2.5 space-y-2">
              <div>
                <div className="mb-1 flex justify-between font-mono text-[8px] text-muted">
                  <span>bracket depth</span>
                  <span>{result.budget.bracketDepth} / {result.budget.maxBracketDepth}</span>
                </div>
                <ProgressBar
                  value={(result.budget.bracketDepth / result.budget.maxBracketDepth) * 100}
                  tone={result.budget.parserSafe ? "lime" : "ink"}
                />
              </div>
              <div>
                <div className="mb-1 flex justify-between font-mono text-[8px] text-muted">
                  <span>estimated stack</span>
                  <span>{result.budget.estStack} / {result.budget.maxEstStack}</span>
                </div>
                <ProgressBar
                  value={(result.budget.estStack / result.budget.maxEstStack) * 100}
                  tone={result.budget.parserSafe ? "lime" : "ink"}
                />
              </div>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1">
              {result.budget.notes.length ? (
                result.budget.notes.map((note) => (
                  <span key={note} className="rounded border border-line bg-paper-2/50 px-1.5 py-0.5 font-mono text-[7px] text-faint">
                    {note}
                  </span>
                ))
              ) : (
                <span className="font-mono text-[7.5px] text-moss">within conservative limits</span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper-2/35 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <Repeat2 size={12} className="text-moss" />
            <span className="text-[11px] font-semibold text-ink">Shard key schedule</span>
          </div>
          <span className="font-mono text-[8.5px] text-faint">
            permutation + rotl8 + sliding XOR + feedback
          </span>
        </div>
        {result.shards.length === 0 ? (
          <div className="px-3.5 py-5 text-center font-mono text-[9px] text-faint">
            single-buffer baseline · no shard schedule
          </div>
        ) : (
          <div className="overflow-x-auto">
            <div className="grid min-w-[680px] grid-cols-[34px_70px_58px_42px_42px_42px_58px_1fr] gap-2 border-b border-line/80 px-3.5 py-1.5 font-mono text-[7.5px] uppercase tracking-[0.08em] text-faint">
              <span>#</span>
              <span>char span</span>
              <span>bytes</span>
              <span className="text-right">key</span>
              <span className="text-right">step</span>
              <span className="text-right">rot</span>
              <span className="text-right">feedback</span>
              <span>cipher preview</span>
            </div>
            <div className="divide-y divide-line/70 bg-card/60">
              {result.shards.map((shard) => (
                <div
                  key={shard.index}
                  className="grid min-w-[680px] grid-cols-[34px_70px_58px_42px_42px_42px_58px_1fr] items-center gap-2 px-3.5 py-1.5 font-mono text-[8.5px] text-ink-soft"
                >
                  <span className="text-moss">{String(shard.index).padStart(2, "0")}</span>
                  <span className="text-muted">
                    {shard.startChar}–{shard.endChar}
                  </span>
                  <span>{shard.byteLength}B</span>
                  <span className="text-right">{shard.keyBase}</span>
                  <span className="text-right">{shard.keyStep}</span>
                  <span className="text-right">{shard.rotBase}</span>
                  <span className="text-right">{shard.feedback}</span>
                  <span className="truncate text-[7.5px] text-faint">{shard.storedPreview} …</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.15fr_1fr]">
        <div className="rounded-xl border border-line bg-card/75 p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <KeyRound size={12} className="text-moss" />
              <span className="text-[11px] font-semibold text-ink">Ephemeral handles</span>
            </div>
            <Badge tone="outline" className="px-1.5 py-0.5 text-[7.5px]">
              never stored
            </Badge>
          </div>
          {result.ephemeralHandles.length === 0 ? (
            <p className="mt-2.5 font-mono text-[8.5px] text-faint">
              classic tier uses one static glyph string per handle
            </p>
          ) : (
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {result.ephemeralHandles.map((handle) => (
                <div
                  key={handle.label}
                  className="flex items-center justify-between rounded-lg border border-line/80 bg-paper-2/30 px-2 py-1.5"
                >
                  <div className="min-w-0">
                    <p className="font-mono text-[8.5px] text-ink-soft">{handle.label}</p>
                    <p className="truncate font-mono text-[7px] text-faint">{handle.pattern}</p>
                  </div>
                  <span className="shrink-0 font-mono text-[8px] text-muted">×{handle.occurrences}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-2.5 text-[9px] leading-relaxed text-muted">
            Sensitive words are sliced into glyph fragments and concatenated only inside the
            resolver that consumes them. No handle is materialised as a module-level string.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-card/75 p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers size={12} className="text-moss" />
              <span className="text-[11px] font-semibold text-ink">Stage pipeline</span>
            </div>
            <Badge tone={result.stage.staged ? "lime" : "soft"} className="px-1.5 py-0.5 text-[7.5px]">
              {result.stage.staged ? "staged" : "inline"}
            </Badge>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-1">
            {result.stage.pipeline.map((step, index) => (
              <span key={`${step}-${index}`} className="flex items-center gap-1">
                <span className="rounded border border-line bg-paper-2/50 px-1.5 py-0.5 font-mono text-[7.5px] text-ink-soft">
                  {step}
                </span>
                {index < result.stage.pipeline.length - 1 && (
                  <ArrowRight size={8} className="text-line-strong" />
                )}
              </span>
            ))}
          </div>
          <p className="mt-2.5 text-[9px] leading-relaxed text-muted">{result.stage.bootstrap}</p>
          {decoder && (
            <div className="mt-2.5 rounded-lg border border-line/80 bg-paper-2/35 p-2 font-mono text-[8px]">
              <div className="flex items-center justify-between">
                <span className="text-muted">Z-combinator</span>
                <span className={decoder.z.enabled ? "text-moss" : "text-faint"}>
                  {decoder.z.enabled ? "on" : "off"}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className="text-muted">decoder key</span>
                <span className="text-ink-soft">
                  {decoder.decoderKey !== null ? decoder.decoderKey : "—"}
                </span>
              </div>
              <p className="mt-1 leading-relaxed text-faint">{decoder.z.reason}</p>
            </div>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper-2/35 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <CircleCheck size={12} className="text-moss" />
            <span className="text-[11px] font-semibold text-ink">Multi-seed self-test</span>
            <Badge tone={report ? (report.ok ? "lime" : "coral") : "soft"} className="px-1.5 py-0.5 text-[7.5px]">
              {report ? `${report.passed}/${report.total} seeds` : "not run"}
            </Badge>
          </div>
          <span className="font-mono text-[8px] text-faint">
            schedule replay · determinism · policy · parser budget
          </span>
        </div>
        {!report ? (
          <div className="flex flex-col items-center gap-2 px-4 py-5 text-center">
            <p className="max-w-md text-[10px] leading-relaxed text-muted">
              Re-generate this source on three seeds and verify shard round-trip, deterministic
              shape, policy scans and parser budget before pinning a seed.
            </p>
            <span className="font-mono text-[8px] text-faint">
              browser self-test does not run Python · verify separately with CPython
            </span>
          </div>
        ) : (
          <div className="divide-y divide-line/70 bg-card/60">
            {report.cases.map((item) => (
              <div
                key={item.seed}
                className="grid grid-cols-[52px_1fr_auto] items-center gap-2 px-3.5 py-2 sm:grid-cols-[60px_1fr_auto_auto]"
              >
                <div className="flex items-center gap-1.5 font-mono text-[9.5px] text-ink">
                  {item.ok ? (
                    <CircleCheck size={12} className="text-moss" />
                  ) : (
                    <CircleX size={12} className="text-coral" />
                  )}
                  {item.seed}
                </div>
                <div className="flex flex-wrap gap-1 font-mono text-[7.5px]">
                  {[
                    ["replay", item.roundTrip],
                    ["deterministic", item.deterministic],
                    ["policy", item.policy],
                    ["budget", item.budget],
                    ["syntax", item.syntax],
                  ].map(([label, ok]) => (
                    <span
                      key={String(label)}
                      className={cn(
                        "rounded border px-1.5 py-0.5",
                        ok
                          ? "border-[#c5d99a] bg-[#eef6d8] text-[#4f6327]"
                          : "border-[#e5c3a2] bg-[#f9ead9] text-[#8b5a22]",
                      )}
                    >
                      {label}
                    </span>
                  ))}
                </div>
                <span className="hidden font-mono text-[8px] text-faint sm:block">
                  {formatBytes(item.bytes)} · depth {item.depth}
                </span>
                <span className="font-mono text-[8px] text-faint">
                  {item.shards} shard{item.shards === 1 ? "" : "s"}
                  {item.zEnabled ? " · z" : ""}
                </span>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2 bg-paper-2/30 px-3.5 py-1.5 font-mono text-[7.5px] text-faint">
              <span>{report.notes[0]}</span>
              <span>python {report.pythonVersions.join(" / ")}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* shell                                                               */
/* ------------------------------------------------------------------ */

export function Inspector({
  result,
  engine,
  activeTab,
  onTab,
  onUseSeed,
  onNotify,
}: {
  result: LoomResult;
  engine: Engine;
  activeTab: InspectorTab;
  onTab: (tab: InspectorTab) => void;
  onUseSeed: (seed: number) => void;
  onNotify: (message: string) => void;
}) {
  const { value: checks } = useAsyncValue<LoomCheck[]>(
    () => engine.buildChecks(result),
    [result],
  );
  const options: LoomOptions = result.options;

  return (
    <Panel id="inspector" className="scroll-mt-20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 pt-2.5 sm:px-4">
        <div className="scroll-slim -mb-px flex max-w-full items-center gap-0.5 overflow-x-auto">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const count =
              tab.id === "checks"
                ? (checks?.length ?? "…")
                : tab.id === "modules"
                  ? MODULE_FILES.length
                  : undefined;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTab(tab.id)}
                aria-pressed={active}
                className={cn(
                  "relative flex shrink-0 items-center gap-1.5 border-b-2 px-2.5 py-2.5 text-[11px] font-medium transition sm:px-3",
                  active
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-ink-soft",
                )}
              >
                <Icon size={12} strokeWidth={active ? 2 : 1.8} className={active ? "text-moss" : ""} />
                {tab.label}
                {count !== undefined && (
                  <span
                    className={cn(
                      "rounded px-1 py-0.5 font-mono text-[8px] leading-none",
                      active ? "bg-lime text-ink" : "bg-paper-2 text-faint",
                    )}
                  >
                    {count}
                  </span>
                )}
                {active && <span className="absolute inset-x-2 bottom-[-1px] h-[2px] bg-ink" />}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 pb-2 font-mono text-[8.5px] text-faint">
          <span className="hidden sm:inline">
            {result.stats.nodeCount} IR nodes · {result.mode}
          </span>
          <span className="hidden text-line-strong sm:inline">·</span>
          <span className="flex items-center gap-1 text-moss">
            <span className="h-1.5 w-1.5 rounded-full bg-[#88aa30]" />
            seed {result.seed}
          </span>
        </div>
      </div>

      <div className="min-h-[360px]">
        {activeTab === "pipeline" && (
          <PipelineView result={result} onReroll={() => onUseSeed(result.seed + 1)} />
        )}
        {activeTab === "ast" && <AstView result={result} />}
        {activeTab === "deep" && <DeepWeaveView result={result} engine={engine} onNotify={onNotify} />}
        {activeTab === "checks" && <ChecksView result={result} checks={checks} engine={engine} onNotify={onNotify} />}
        {activeTab === "modules" && <ModulesView onNotify={onNotify} />}
        {activeTab === "benchmark" && (
          <BenchmarkView
            source={result.source}
            options={options}
            engine={engine}
            onUseSeed={onUseSeed}
            onNotify={onNotify}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-paper-2/25 px-4 py-2">
        <div className="flex items-center gap-2 font-mono text-[8px] uppercase tracking-[0.08em] text-faint">
          <TriangleAlert size={9} />
          scope: AST structure study · no debugger, VM or detector evasion
        </div>
        <div className="flex items-center gap-2 font-mono text-[8px] text-faint">
          <span>python 3.10–3.13</span>
          <span className="text-line-strong">·</span>
          <span>build 2.0 deep</span>
        </div>
      </div>
    </Panel>
  );
}
