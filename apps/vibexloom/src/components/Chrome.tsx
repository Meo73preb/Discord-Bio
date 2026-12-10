import {
  BookOpen,
  Braces,
  FileCode2,
  FlaskConical,
  Gauge,
  GitBranch,
  LayoutDashboard,
  LifeBuoy,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { Badge, DotSeparator, Eyebrow, LiveDot } from "@/components/ui";

export type NavKey = "workbench" | "pipeline" | "checks" | "modules" | "benchmark";

export const NAV_ITEMS: { key: NavKey; label: string; icon: typeof GitBranch; hint: string }[] = [
  { key: "workbench", label: "Workbench", icon: LayoutDashboard, hint: "weave" },
  { key: "pipeline", label: "Pipeline", icon: GitBranch, hint: "DAG" },
  { key: "checks", label: "Verification", icon: FlaskConical, hint: "suite" },
  { key: "modules", label: "Modules", icon: FileCode2, hint: "5" },
  { key: "benchmark", label: "Benchmarks", icon: Gauge, hint: "seed" },
];

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span
        className={cn(
          "font-display italic leading-none tracking-[-0.02em] text-ink",
          compact ? "text-[25px]" : "text-[31px]",
        )}
      >
        Vibe
      </span>
      <span className={cn("font-mono text-muted", compact ? "text-[10px]" : "text-[11px]")}>
        ×
      </span>
      <span
        className={cn(
          "font-mono font-semibold leading-none tracking-[-0.05em] text-ink",
          compact ? "text-[17px]" : "text-[21px]",
        )}
      >
        Loom
      </span>
    </div>
  );
}

export function Sidebar({
  active,
  onNavigate,
  seed,
}: {
  active: NavKey;
  onNavigate: (key: NavKey) => void;
  seed: number;
}) {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[230px] flex-col border-r border-line bg-[#f7f5ed] lg:flex">
      <div className="border-b border-line px-5 pb-5 pt-6">
        <Wordmark />
        <div className="mt-2 flex items-center gap-2">
          <Eyebrow className="text-[8.5px] tracking-[0.16em]">Expression studio</Eyebrow>
          <span className="h-3 flex-1 border-b border-dashed border-line-strong/70" />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 pt-5 scroll-slim">
        <div className="mb-2 flex items-center justify-between px-2">
          <Eyebrow>Studio</Eyebrow>
          <Badge tone="outline" className="px-1.5 py-0.5 text-[8.5px]">
            local
          </Badge>
        </div>
        <nav className="space-y-1" aria-label="Studio navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "group flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left text-[12.5px] transition",
                  isActive
                    ? "border-ink bg-ink text-paper shadow-[0_4px_14px_-10px_rgba(25,28,23,0.9)]"
                    : "border-transparent text-ink-soft hover:border-line hover:bg-paper-2/70",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 items-center justify-center rounded-md border transition",
                    isActive
                      ? "border-white/10 bg-white/[0.07] text-lime"
                      : "border-line/80 bg-card/60 text-moss group-hover:border-line-strong",
                  )}
                >
                  <Icon size={13} strokeWidth={1.8} />
                </span>
                <span className="flex-1">{item.label}</span>
                <span
                  className={cn(
                    "font-mono text-[9px] uppercase tracking-[0.08em]",
                    isActive ? "text-paper/45" : "text-faint",
                  )}
                >
                  {item.hint}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="mb-2 mt-6 flex items-center justify-between px-2">
          <Eyebrow>Reference</Eyebrow>
          <Braces size={11} className="text-faint" />
        </div>
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onNavigate("modules")}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-ink-soft transition hover:bg-paper-2/70"
          >
            <BookOpen size={14} className="text-muted" strokeWidth={1.8} />
            Output contract
            <span className="ml-auto font-mono text-[9px] text-faint">5 files</span>
          </button>
          <a
            href="#scope"
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] text-ink-soft transition hover:bg-paper-2/70"
          >
            <ShieldCheck size={14} className="text-muted" strokeWidth={1.8} />
            Safety scope
          </a>
        </div>

        <div className="relative mt-6 overflow-hidden rounded-xl border border-line bg-card/80 p-3">
          <div className="thread-field pointer-events-none absolute inset-0 opacity-60" />
          <div className="relative">
            <div className="flex items-center justify-between">
              <Badge tone="lime" className="px-2 py-0.5 text-[8.5px]">
                Build 0.9.4
              </Badge>
              <Sparkles size={12} className="text-moss" />
            </div>
            <p className="mt-2.5 text-[11px] leading-relaxed text-ink-soft">
              Deterministic DAG weaving with a bounded lowering pass.
            </p>
            <div className="mt-3 flex items-center justify-between border-t border-line/80 pt-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-faint">
                Py 3.10 – 3.13
              </span>
              <span className="flex items-center gap-1.5 font-mono text-[9px] text-moss">
                <LiveDot /> session
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-line px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-ink bg-lime font-mono text-[9px] font-semibold text-ink">
              V×L
            </span>
            <div className="leading-tight">
              <p className="font-mono text-[10px] text-ink">seed · {seed}</p>
              <p className="text-[9.5px] text-muted">local workspace</p>
            </div>
          </div>
          <a
            href="#scope"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-line text-muted transition hover:border-ink hover:text-ink"
            aria-label="Safety scope"
          >
            <LifeBuoy size={12} />
          </a>
        </div>
      </div>
    </aside>
  );
}

export function TopBar({
  seed,
  mode,
  checksOn,
  onToggleChecks,
  onDocs,
  onExport,
  onOpenMobileNav,
}: {
  seed: number;
  mode: string;
  checksOn: boolean;
  onToggleChecks: () => void;
  onDocs: () => void;
  onExport: () => void;
  onOpenMobileNav: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/88 backdrop-blur-md">
      <div className="mx-auto flex h-[58px] max-w-[1560px] items-center justify-between gap-3 px-4 md:px-6 xl:px-8">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="flex items-center rounded-lg border border-line bg-card/70 px-2 py-1.5 lg:hidden"
            aria-label="Open navigation"
          >
            <Wordmark compact />
          </button>
          <div className="hidden items-center gap-2 text-[11px] lg:flex">
            <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-faint">
              workspace
            </span>
            <DotSeparator />
            <span className="font-medium text-ink">Expression loom</span>
            <DotSeparator />
            <span className="font-mono text-[10px] text-muted">seed {seed}</span>
            <Badge tone="soft" className="ml-1 px-2 py-0.5 text-[9px]">
              {mode === "pure-lambda" ? "pure λ" : "DAG · exec"}
            </Badge>
          </div>
          <div className="lg:hidden">
            <Badge tone="soft" className="px-2 py-1 text-[9px]">
              seed {seed}
            </Badge>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleChecks}
            className="hidden items-center gap-2 rounded-full border border-line bg-card/60 px-2.5 py-1.5 font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted transition hover:border-line-strong hover:text-ink md:flex"
            aria-pressed={checksOn}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                checksOn ? "bg-[#87a92e]" : "bg-line-strong",
              )}
            />
            checks {checksOn ? "on" : "off"}
          </button>
          <button
            type="button"
            onClick={onDocs}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium text-ink-soft transition hover:bg-paper-2"
          >
            <BookOpen size={13} strokeWidth={1.9} />
            <span className="hidden sm:inline">Docs</span>
          </button>
          <button
            type="button"
            onClick={onExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink bg-ink px-3 py-1.5 text-[11.5px] font-medium text-paper transition hover:bg-[#2a3026]"
          >
            <Braces size={13} strokeWidth={1.9} className="text-lime" />
            Export
          </button>
        </div>
      </div>
    </header>
  );
}
