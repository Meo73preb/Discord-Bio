import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Check, Menu, ShieldCheck, Sparkles, X } from "lucide-react";
import { formatBytes, randomSeed } from "@/lib/format";
import { useEngine } from "@/lib/engine";
import type { LoomResult, Mode, WeaveTier } from "@/lib/types";
import { DEFAULT_PRESET, PAYLOAD_PRESETS } from "@/data/presets";
import { MODULE_FILES } from "@/data/modules";
import { NAV_ITEMS, Sidebar, TopBar, Wordmark, type NavKey } from "@/components/Chrome";
import { ConfigPanel, SourcePanel } from "@/components/InputColumn";
import { OutputPanel } from "@/components/OutputPanel";
import { ContractSnapshot } from "@/components/ContractSnapshot";
import { Inspector, type InspectorTab } from "@/components/Inspector";
import { PyBridgePanel } from "@/components/PyBridgePanel";
import { Badge, DotSeparator, Eyebrow, LiveDot } from "@/components/ui";
import { cn } from "@/utils/cn";

interface ToastState {
  id: number;
  message: string;
}

const INITIAL_OPTIONS = {
  seed: 7,
  maxDepth: 4,
  inlineBudget: 6,
  mode: "dag-exec" as Mode,
  weaveTier: "mba-entangled" as WeaveTier,
  mbaDepth: 2,
  shardCount: 3,
  zCombinatorLoop: true,
  codeIntegritySalt: true,
};

export default function App() {
  const engine = useEngine();
  const { iframeRef, ready: engineReady, error: engineError } = engine;
  const [source, setSource] = useState(DEFAULT_PRESET.source);
  const [presetId, setPresetId] = useState(DEFAULT_PRESET.id);
  const [seed, setSeed] = useState(INITIAL_OPTIONS.seed);
  const [maxDepth, setMaxDepth] = useState(INITIAL_OPTIONS.maxDepth);
  const [inlineBudget, setInlineBudget] = useState(INITIAL_OPTIONS.inlineBudget);
  const [mode, setMode] = useState<Mode>(INITIAL_OPTIONS.mode);
  const [weaveTier, setWeaveTier] = useState<WeaveTier>(INITIAL_OPTIONS.weaveTier);
  const [mbaDepth, setMbaDepth] = useState(INITIAL_OPTIONS.mbaDepth);
  const [shardCount, setShardCount] = useState(INITIAL_OPTIONS.shardCount);
  const [zCombinatorLoop, setZCombinatorLoop] = useState(INITIAL_OPTIONS.zCombinatorLoop);
  const [codeIntegritySalt, setCodeIntegritySalt] = useState(INITIAL_OPTIONS.codeIntegritySalt);
  const [checksOn, setChecksOn] = useState(true);
  const [result, setResult] = useState<LoomResult | null>(null);
  const [pending, setPending] = useState(false);
  const [activeNav, setActiveNav] = useState<NavKey>("workbench");
  const [tab, setTab] = useState<InspectorTab>("pipeline");
  const [toast, setToast] = useState<ToastState | null>(null);
  const [mobileNav, setMobileNav] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const [generatedKey, setGeneratedKey] = useState(() => JSON.stringify([DEFAULT_PRESET.source, INITIAL_OPTIONS]));
  const [processingError, setProcessingError] = useState<string | null>(null);

  const options = useMemo(
    () => ({
      seed,
      maxDepth,
      inlineBudget,
      mode,
      weaveTier,
      mbaDepth,
      shardCount,
      zCombinatorLoop,
      codeIntegritySalt,
    }),
    [seed, maxDepth, inlineBudget, mode, weaveTier, mbaDepth, shardCount, zCombinatorLoop, codeIntegritySalt],
  );

  const preset = PAYLOAD_PRESETS.find((item) => item.id === presetId) ?? DEFAULT_PRESET;
  const currentKey = JSON.stringify([source, options]);
  const inputIsDirty = currentKey !== generatedKey;

  const notify = useCallback((message: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    const next = { id: Date.now(), message };
    setToast(next);
    toastTimer.current = window.setTimeout(() => {
      setToast((current) => (current?.id === next.id ? null : current));
    }, 2800);
  }, []);

  const weaveNow = useCallback(async () => {
    if (pending) return;
    const key = JSON.stringify([source, options]);
    setProcessingError(null);
    setPending(true);
    const startedAt = Date.now();
    try {
      const next = await engine.generate(source, options);
      const elapsed = Date.now() - startedAt;
      setResult(next);
      setGeneratedKey(key);
      setProcessingError(null);
      notify(`Woven · ${elapsed.toFixed(1)} ms · ${formatBytes(next?.stats?.bytes ?? 0)}`);
    } catch (error) {
      setProcessingError(error instanceof Error ? error.message : String(error));
    } finally {
      setPending(false);
    }
    // currentKey intentionally not a dependency — the key is derived locally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, options, pending, source, notify]);

  const autoRunRef = useRef(false);
  useEffect(() => {
    if (autoRunRef.current || !engineReady || engineError) return;
    autoRunRef.current = true;
    void weaveNow();
  }, [engineReady, engineError, weaveNow]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        weaveNow();
      }
      if (event.key === "Escape") setMobileNav(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [weaveNow]);

  const scrollToInspector = () => {
    window.setTimeout(() => {
      document.getElementById("inspector")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 30);
  };

  const handleNav = (key: NavKey) => {
    setMobileNav(false);
    setActiveNav(key);
    if (key === "workbench") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    setTab(key);
    scrollToInspector();
  };

  const handleTab = (next: InspectorTab) => {
    setTab(next);
    setActiveNav(next === "ast" || next === "deep" ? "workbench" : next);
  };

  const handlePreset = (id: string) => {
    const next = PAYLOAD_PRESETS.find((item) => item.id === id);
    if (!next) return;
    setPresetId(id);
    setSource(next.source);
    if (next.suggestedMode) setMode(next.suggestedMode);
    notify(`Loaded ${next.name} · ${next.file}`);
  };

  const handleReset = () => {
    setSeed(INITIAL_OPTIONS.seed);
    setMaxDepth(INITIAL_OPTIONS.maxDepth);
    setInlineBudget(INITIAL_OPTIONS.inlineBudget);
    setMode(INITIAL_OPTIONS.mode);
    setWeaveTier(INITIAL_OPTIONS.weaveTier);
    setMbaDepth(INITIAL_OPTIONS.mbaDepth);
    setShardCount(INITIAL_OPTIONS.shardCount);
    setZCombinatorLoop(INITIAL_OPTIONS.zCombinatorLoop);
    setCodeIntegritySalt(INITIAL_OPTIONS.codeIntegritySalt);
    setChecksOn(true);
    setSource(DEFAULT_PRESET.source);
    setPresetId(DEFAULT_PRESET.id);
    notify("Loom configuration reset");
  };

  const handleUseSeed = (nextSeed: number) => {
    setSeed(Math.max(1, Math.min(999999, nextSeed)));
    notify(`Seed ${nextSeed} pinned`);
  };

  const exportOutput = () => {
    if (!result) return;
    if (inputIsDirty || pending) {
      notify("Click Weave expression to update the output before exporting.");
      return;
    }
    const blob = new Blob([result.code, "\n"], { type: "text/x-python;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `loom_seed_${String(result.seed).padStart(3, "0")}.py`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    notify("Woven expression exported");
  };

  const handleMode = (nextMode: Mode) => {
    setMode(nextMode);
    notify(nextMode === "pure-lambda" ? "Pure-lambda dispatch selected" : "DAG executable mode selected");
  };

  const signature = result?.signature ?? "";

  return (
    <div className="min-h-screen bg-paper text-ink">
      {/* Single hidden Pyodide engine iframe — all obfuscated loom logic lives here. */}
      <iframe
        ref={iframeRef}
        src="/vibexloom-loader/"
        title="VibeXloom Pyodide engine"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
      <Sidebar active={activeNav} onNavigate={handleNav} seed={seed} />

      <div className="lg:pl-[230px]">
        <TopBar
          seed={seed}
          mode={mode}
          checksOn={checksOn}
          onToggleChecks={() => setChecksOn((value) => !value)}
          onDocs={() => handleNav("modules")}
          onExport={exportOutput}
          onOpenMobileNav={() => setMobileNav(true)}
        />

        <main className="mx-auto max-w-[1560px] px-3 pb-10 pt-4 sm:px-5 xl:px-8">
          {/* hero ---------------------------------------------------- */}
          <section className="hero relative overflow-hidden rounded-2xl border border-line bg-[#f8f6ee]">
            <div className="thread-field pointer-events-none absolute inset-0 opacity-70" />
            <div
              className="pointer-events-none absolute -right-24 -top-32 h-[330px] w-[330px] rounded-full opacity-60"
              style={{
                background:
                  "radial-gradient(circle at center, rgba(216,255,95,0.5) 0%, rgba(216,255,95,0.12) 48%, transparent 70%)",
              }}
            />
            <div className="relative flex flex-col gap-5 p-4 sm:p-6 xl:flex-row xl:items-stretch xl:justify-between">
              <div className="min-w-0 max-w-[780px]">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-moss">
                    <LiveDot />
                    live workbench
                  </span>
                  <DotSeparator />
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                    build 2.0 · deep
                  </span>
                  <DotSeparator />
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-faint">
                    MBA → shards → loader
                  </span>
                </div>
                <h1 className="mt-2.5 max-w-[720px] text-balance font-display text-[38px] leading-[0.94] tracking-[-0.025em] text-ink sm:text-[48px] xl:text-[52px]">
                  Weave Python into{" "}
                  <span className="relative inline-block italic text-moss">
                    one expression.
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 260 12"
                      preserveAspectRatio="none"
                      className="absolute -bottom-1.5 left-0 h-2 w-full text-lime-deep/80"
                    >
                      <path
                        d="M1 8C48 3 93 3 132 6C172 9 215 8 259 3"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                      />
                    </svg>
                  </span>
                </h1>
                <p className="mt-3 max-w-[610px] text-[12.5px] leading-relaxed text-muted sm:text-[13px]">
                  A deterministic DAG → IR → deep-weave pass: MBA key glyphs, chunked ARX shards and a
                  runtime-linked salt. Each seed reshapes the tree while payload behaviour stays fixed.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  <Badge tone="outline" className="px-2 py-1 text-[8.5px]">
                    <Check size={9} /> import-free output
                  </Badge>
                  <Badge tone="outline" className="px-2 py-1 text-[8.5px]">
                    <Check size={9} /> guarded identifiers
                  </Badge>
                  <Badge tone="outline" className="px-2 py-1 text-[8.5px]">
                    <Check size={9} /> builtins dict / module
                  </Badge>
                  <Badge tone="lime" className="px-2 py-1 text-[8.5px]">
                    MBA · {(result?.shards.length || 1)} shards
                  </Badge>
                  <Badge tone="outline" className="px-2 py-1 text-[8.5px]">
                    <Check size={9} /> runtime salt
                  </Badge>
                </div>
              </div>

              <div className="relative hidden w-[250px] shrink-0 overflow-hidden rounded-xl border border-ink bg-ink p-4 text-paper shadow-[0_18px_36px_-28px_rgba(25,28,23,0.9)] xl:flex xl:flex-col xl:justify-between">
                <div className="thread-dark pointer-events-none absolute inset-0" />
                <div className="relative flex items-center justify-between">
                  <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-paper/45">
                    Weave state
                  </span>
                  <span className="flex items-center gap-1.5 font-mono text-[8px] text-lime">
                    <LiveDot /> {pending ? "weaving" : "ready"}
                  </span>
                </div>
                <div className="relative mt-3 flex items-end justify-between">
                  <div>
                    <div className="font-display text-[46px] leading-none tracking-[-0.03em] text-lime">
                      {String(seed).padStart(2, "0")}
                    </div>
                    <div className="mt-0.5 font-mono text-[8px] uppercase tracking-[0.12em] text-paper/40">
                      active seed
                    </div>
                  </div>
                  <div className="rounded border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[8px] text-paper/60">
                    {mode === "pure-lambda" ? "pure λ" : "dag exec"}
                  </div>
                </div>
                <div className="relative mt-4 space-y-2 border-t border-white/10 pt-3">
                  {[
                    ["IR nodes", result ? String(result.stats.nodeCount) : "—"],
                    ["λ nodes", result ? String(result.stats.lambdaCount).padStart(2, "0") : "—"],
                    ["AST depth", result ? String(result.stats.astDepth) : "—"],
                    ["parse est.", result ? `${result.stats.parseMs.toFixed(1)}ms` : "—"],
                  ].map(([label, value]) => (
                    <div key={label} className="flex items-center justify-between">
                      <span className="font-mono text-[8.5px] uppercase tracking-[0.07em] text-paper/40">
                        {label}
                      </span>
                      <span className="font-mono text-[10px] text-paper">{value}</span>
                    </div>
                  ))}
                </div>
                <div className="relative mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 font-mono text-[7.5px] uppercase tracking-[0.08em] text-paper/35">
                  <span>seed → shape</span>
                  <span className="text-lime/70">{signature ? signature.split("-")[1] : "—"}</span>
                </div>
              </div>
            </div>

            <div className="relative flex flex-wrap items-center justify-between gap-2 border-t border-line bg-card/45 px-4 py-2 sm:px-6">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
                <span className="flex items-center gap-1 text-moss">
                  <ShieldCheck size={10} /> ast study scope
                </span>
                <span className="hidden text-line-strong sm:inline">·</span>
                <span>no import shims</span>
                <span className="hidden text-line-strong sm:inline">·</span>
                <span>no debugger / VM evasion</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[8.5px] text-faint">
                <span className="h-1.5 w-1.5 rounded-full bg-[#88aa30]" />
                output contract {(result?.sensitiveHits.length ?? 0) === 0 ? "clean" : "review"}
              </div>
            </div>
          </section>

          {/* workbench ----------------------------------------------- */}
          <div className="mt-4 grid items-start gap-4 xl:grid-cols-[minmax(360px,412px)_minmax(0,1fr)]">
            <div className="space-y-4">
              <SourcePanel
                source={source}
                file={preset.file}
                presetId={presetId}
                presets={PAYLOAD_PRESETS}
                description={preset.description}
                tags={preset.tags}
                onChange={setSource}
                onPreset={handlePreset}
                onNotify={notify}
              />
              <ConfigPanel
                seed={seed}
                maxDepth={maxDepth}
                inlineBudget={inlineBudget}
                mode={mode}
                weaveTier={weaveTier}
                mbaDepth={mbaDepth}
                shardCount={shardCount}
                zCombinatorLoop={zCombinatorLoop}
                codeIntegritySalt={codeIntegritySalt}
                onWeaveTier={(value) => {
                  setWeaveTier(value);
                  notify(`Tier · ${value === "classic" ? "classic v1" : value === "mba-entangled" ? "MBA entangled" : "multi-stage VM"}`);
                }}
                onMbaDepth={setMbaDepth}
                onShardCount={setShardCount}
                onZCombinator={setZCombinatorLoop}
                onIntegritySalt={setCodeIntegritySalt}
                checksOn={checksOn}
                signature={signature}
                pending={pending}
                inputIsDirty={inputIsDirty}
                onSeed={setSeed}
                onMaxDepth={setMaxDepth}
                onInlineBudget={setInlineBudget}
                onMode={handleMode}
                onChecks={setChecksOn}
                onWeave={weaveNow}
                onReset={handleReset}
                onRandomSeed={() => setSeed(randomSeed())}
              />
            </div>

            <div className="min-w-0 space-y-4">
              {(inputIsDirty || pending || processingError) && (
                <div
                  role={processingError ? "alert" : "status"}
                  className={`rounded-lg border px-3 py-2 font-mono text-[10px] ${
                    processingError
                      ? "border-red-300 bg-red-50 text-red-800"
                      : "border-line bg-card/80 text-muted"
                  }`}
                >
                  {processingError ||
                    (pending
                      ? "Engine is processing the requested snapshot."
                      : "Source or configuration changed. Previous output stays unchanged until you click Weave expression.")}
                </div>
              )}
              {result ? (
                <>
                  <OutputPanel result={result} pending={pending} checksOn={checksOn} onNotify={notify} />
                  <ContractSnapshot result={result} engine={engine} onUseSeed={handleUseSeed} onNotify={notify} />
                </>
              ) : (
                <EnginePlaceholder
                  ready={engineReady}
                  error={engineError}
                  retry={() => {
                    autoRunRef.current = false;
                    void weaveNow();
                  }}
                />
              )}
            </div>
          </div>

          {/* python engine · bridge test */}
          <div className="mt-4">
            <PyBridgePanel engine={engine} />
          </div>

          {/* inspector ----------------------------------------------- */}
          <div className="mt-4">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2 px-1">
              <div>
                <Eyebrow>Inspector</Eyebrow>
                <p className="mt-0.5 text-[12px] text-muted">
                  Trace the weave, audit the contract, read the modules.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone="soft" className="px-2 py-0.5 text-[8px]">
                  {MODULE_FILES.length} python modules
                </Badge>
                <button
                  type="button"
                  onClick={() => handleNav("benchmark")}
                  className="inline-flex items-center gap-1 font-mono text-[9px] text-muted transition hover:text-ink"
                >
                  seed sweep <ArrowUpRight size={10} />
                </button>
              </div>
            </div>
            {result ? (
              <Inspector
                result={result}
                engine={engine}
                activeTab={tab}
                onTab={handleTab}
                onUseSeed={handleUseSeed}
                onNotify={notify}
              />
            ) : (
              <EnginePlaceholder
                ready={engineReady}
                error={engineError}
                compact
              />
            )}
          </div>

          {/* scope + decisions ---------------------------------------- */}
          <div id="scope" className="mt-4 grid scroll-mt-20 gap-3 md:grid-cols-3">
            <div className="rounded-xl border border-line bg-card/70 p-3.5">
              <div className="flex items-center gap-2">
                <ShieldCheck size={13} className="text-moss" />
                <Eyebrow>Scope guard</Eyebrow>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                Built for AST structure study and compiler passes. No debugger detection, VM
                evasion, anti-analysis or destructive behaviour is generated.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-card/70 p-3.5">
              <div className="flex items-center gap-2">
                <Check size={13} className="text-moss" />
                <Eyebrow>Output contract</Eyebrow>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                A single expression. No import nodes, no guarded plaintext identifiers, no
                traceback patching. Runtime supports dict or module builtins on Python 3.10–3.13.
              </p>
            </div>
            <div className="rounded-xl border border-line bg-card/70 p-3.5">
              <div className="flex items-center gap-2">
                <Sparkles size={13} className="text-moss" />
                <Eyebrow>Build decisions</Eyebrow>
              </div>
              <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
                Multi-module delivery: <span className="font-mono text-ink-soft">ir</span>,{" "}
                <span className="font-mono text-ink-soft">encoding</span>,{" "}
                <span className="font-mono text-ink-soft">lowering</span>,{" "}
                <span className="font-mono text-ink-soft">cli</span>,{" "}
                <span className="font-mono text-ink-soft">test_loom</span>. Benchmark mode is
                included with per-seed parse, depth and size comparisons.
              </p>
            </div>
          </div>

          <footer className="mt-6 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Wordmark compact />
              <span className="hidden h-4 border-l border-line sm:block" />
              <span className="hidden text-[10px] text-muted sm:block">
                deep-weave expression studio
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[8.5px] uppercase tracking-[0.08em] text-faint">
              <span>build 2.0 · deep</span>
              <span className="text-line-strong">·</span>
              <span>python 3.10 – 3.13</span>
              <span className="text-line-strong">·</span>
              <span>seed {seed}</span>
              <span className="text-line-strong">·</span>
              <span className="text-moss">local session</span>
            </div>
          </footer>
        </main>
      </div>

      {/* mobile nav ------------------------------------------------ */}
      {mobileNav && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNav(false)}
            className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
          />
          <div className="absolute inset-y-0 left-0 w-[288px] overflow-y-auto border-r border-line bg-[#f7f5ed] p-4 shadow-2xl fade-rise">
            <div className="flex items-center justify-between">
              <Wordmark />
              <button
                type="button"
                onClick={() => setMobileNav(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-card text-ink-soft"
                aria-label="Close menu"
              >
                <X size={15} />
              </button>
            </div>
            <div className="mt-5">
              <Eyebrow>Studio</Eyebrow>
              <div className="mt-2 space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => handleNav(item.key)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-[12.5px]",
                        active
                          ? "border-ink bg-ink text-paper"
                          : "border-transparent text-ink-soft hover:bg-paper-2/70",
                      )}
                    >
                      <Icon size={14} className={active ? "text-lime" : "text-moss"} />
                      {item.label}
                      <span className="ml-auto font-mono text-[9px] text-faint">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="mt-5 rounded-xl border border-line bg-paper-2/50 p-3">
              <div className="flex items-center gap-2">
                <ShieldCheck size={12} className="text-moss" />
                <Eyebrow>Safety scope</Eyebrow>
              </div>
              <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
                AST study only. No debugger, VM or analysis evasion. Run untrusted payloads only in
                an isolated interpreter.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileNav(false);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-ink bg-lime px-3 py-2 text-[11.5px] font-semibold text-ink"
            >
              <Menu size={13} /> Back to workbench
            </button>
          </div>
        </div>
      )}

      {/* toast ----------------------------------------------------- */}
      {toast && (
        <div className="pointer-events-none fixed bottom-5 right-4 z-[60] sm:right-6">
          <div className="toast-in flex items-center gap-2.5 rounded-xl border border-panel-line bg-ink px-3.5 py-2.5 text-paper shadow-[0_18px_40px_-18px_rgba(0,0,0,0.55)]">
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-lime text-ink">
              <Check size={10} strokeWidth={3} />
            </span>
            <span className="font-mono text-[10px]">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function EnginePlaceholder({
  ready,
  error,
  compact = false,
  retry,
}: {
  ready: boolean;
  error: string | null;
  compact?: boolean;
  retry?: () => void;
}) {
  const status = error
    ? error
    : ready
      ? "Engine ready — awaiting first weave"
      : "Loading the obfuscated Python engine…";

  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line-strong bg-paper-2/30 ${
        compact ? "px-4 py-6" : "px-4 py-10"
      }`}
      role="status"
    >
      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-faint">
        <span
          className={`h-1.5 w-1.5 rounded-full ${error ? "bg-red-400" : ready ? "bg-lime" : "animate-pulse bg-line-strong"}`}
        />
        {status}
      </div>
      {error ? (
        <button
          type="button"
          onClick={retry}
          className="mt-1 inline-flex h-8 items-center rounded-lg border border-ink bg-card px-3 font-mono text-[9px] uppercase tracking-[0.08em] text-ink transition hover:bg-ink hover:text-paper"
        >
          Retry
        </button>
      ) : (
        <p className="max-w-sm text-center text-[9.5px] leading-relaxed text-faint">
          The engine boots pyodide + the SHA-256-checked obfuscated loom modules. First boot
          downloads the runtime; subsequent loads are instant.
        </p>
      )}
    </div>
  );
}
