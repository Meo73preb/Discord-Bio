import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Check, Copy, Minus, TriangleAlert } from "lucide-react";
import { cn } from "@/utils/cn";
import { highlightPython } from "@/lib/highlight";
import { useState } from "react";

/* ------------------------------------------------------------------ */
/* surfaces                                                            */
/* ------------------------------------------------------------------ */

export function Panel({
  children,
  className,
  id,
}: {
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        "grain overflow-hidden rounded-2xl border border-line bg-card shadow-[0_1px_0_rgba(25,28,23,0.05),0_18px_40px_-38px_rgba(25,28,23,0.55)]",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "font-mono text-[9.5px] font-medium uppercase tracking-[0.18em] text-muted",
        className,
      )}
    >
      {children}
    </span>
  );
}

type BadgeTone = "lime" | "outline" | "ink" | "soft" | "coral" | "sky" | "muted";

const BADGE_TONES: Record<BadgeTone, string> = {
  lime: "border-[#b9dc4a] bg-lime text-ink",
  outline: "border-line-strong bg-transparent text-ink-soft",
  ink: "border-ink bg-ink text-paper",
  soft: "border-line bg-paper-2/70 text-ink-soft",
  coral: "border-[#e4a596] bg-[#fbe7e1] text-[#8f3d29]",
  sky: "border-[#b6cfe3] bg-[#e9f3fb] text-[#31536b]",
  muted: "border-line bg-transparent text-muted",
};

export function Badge({
  children,
  tone = "soft",
  className,
  mono = true,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
  mono?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-[3px] text-[10px] font-medium leading-none",
        mono && "font-mono tracking-[0.01em]",
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return (
    <span className={cn("relative flex h-1.5 w-1.5", className)}>
      <span className="absolute inline-flex h-full w-full rounded-full bg-lime-deep opacity-60 pulse-dot" />
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#6f8a2a]" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* controls                                                            */
/* ------------------------------------------------------------------ */

export function PrimaryButton({
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "group inline-flex items-center justify-center gap-2 rounded-xl border border-ink bg-lime px-4 py-2.5 text-[13px] font-semibold text-ink transition hover:bg-lime-deep active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function GhostButton({
  children,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { children: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-lg border border-line-strong bg-card/60 px-3 py-2 text-[12px] font-medium text-ink-soft transition hover:border-ink hover:bg-paper-2/80 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-[22px] w-[38px] shrink-0 rounded-full border transition-colors",
        checked ? "border-ink bg-ink" : "border-line-strong bg-paper-2",
      )}
    >
      <span
        className={cn(
          "absolute top-[2px] h-[16px] w-[16px] rounded-full transition-all",
          checked ? "left-[18px] bg-lime" : "left-[2px] bg-[#b6b3a6]",
        )}
      />
    </button>
  );
}

export function CopyButton({
  text,
  label = "Copy",
  className,
  onCopied,
  variant = "dark",
}: {
  text: string;
  label?: string;
  className?: string;
  onCopied?: () => void;
  variant?: "dark" | "light" | "icon";
}) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    setCopied(true);
    onCopied?.();
    window.setTimeout(() => setCopied(false), 1600);
  };

  if (variant === "icon") {
    return (
      <button
        type="button"
        onClick={copy}
        title={label}
        aria-label={label}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-md border border-panel-line bg-panel-2 text-panel-muted transition hover:border-[#4c5945] hover:text-paper",
          className,
        )}
      >
        {copied ? <Check size={14} className="text-lime" /> : <Copy size={14} />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-[10px] transition",
        variant === "dark"
          ? "border-panel-line bg-panel-2 text-panel-muted hover:border-[#4c5945] hover:text-paper"
          : "border-line-strong bg-card text-ink-soft hover:border-ink",
        className,
      )}
    >
      {copied ? <Check size={12} className={variant === "dark" ? "text-lime" : "text-moss"} /> : <Copy size={12} />}
      {copied ? "Copied" : label}
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* code                                                                */
/* ------------------------------------------------------------------ */

export function CodeLines({
  code,
  maxHeight = 420,
  wrap = true,
  showNumbers = true,
  className,
  minHeight,
}: {
  code: string;
  maxHeight?: number | string;
  wrap?: boolean;
  showNumbers?: boolean;
  className?: string;
  minHeight?: number | string;
}) {
  const lines = code.split("\n");
  return (
    <div
      className={cn("scroll-dark overflow-auto bg-panel", className)}
      style={{ maxHeight, minHeight }}
    >
      <pre className="min-w-full py-2.5 font-mono text-[11px] leading-[1.85] tracking-[-0.01em]">
        {lines.map((line, index) => (
          <div
            key={index}
            className="flex w-full px-3 transition-colors hover:bg-white/[0.025]"
          >
            {showNumbers && (
              <span className="mr-3 w-6 shrink-0 select-none text-right text-[#525d4c]">
                {index + 1}
              </span>
            )}
            <span
              className={cn(
                "flex-1 text-[#d7e0d0]",
                wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre",
              )}
            >
              {highlightPython(line)}
            </span>
          </div>
        ))}
      </pre>
    </div>
  );
}

export function CodeChrome({
  filename,
  language = "python",
  right,
  dots = true,
}: {
  filename: string;
  language?: string;
  right?: ReactNode;
  dots?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-panel-line bg-panel-2 px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        {dots && (
          <div className="flex shrink-0 items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-[#5a6553]" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#6f7c65]" />
            <span className="h-1.5 w-1.5 rounded-full bg-lime/60" />
          </div>
        )}
        <span className="truncate font-mono text-[10.5px] text-[#c4cec0]">{filename}</span>
        <span className="hidden shrink-0 rounded border border-panel-line px-1.5 py-0.5 font-mono text-[8.5px] uppercase tracking-[0.12em] text-panel-muted sm:inline">
          {language}
        </span>
      </div>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* status                                                              */
/* ------------------------------------------------------------------ */

const STATUS_ICONS = {
  pass: <Check size={12} strokeWidth={2.5} />,
  warn: <TriangleAlert size={12} strokeWidth={2.3} />,
  skip: <Minus size={12} strokeWidth={2.5} />,
  fail: <Minus size={12} strokeWidth={2.5} />,
};

const STATUS_STYLES = {
  pass: "border-[#b9dc4a] bg-lime text-ink",
  warn: "border-[#e5c3a2] bg-[#f9ead9] text-[#8b5a22]",
  skip: "border-line-strong bg-paper-2 text-muted",
  fail: "border-[#e3a89b] bg-[#f8e2dc] text-[#8e3b27]",
};

export function StatusMark({
  status,
  className,
}: {
  status: "pass" | "warn" | "skip" | "fail";
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border",
        STATUS_STYLES[status],
        className,
      )}
    >
      {STATUS_ICONS[status]}
    </span>
  );
}

export function StatusText({
  status,
}: {
  status: "pass" | "warn" | "skip" | "fail";
}) {
  const text = status === "pass" ? "pass" : status === "warn" ? "review" : "skip";
  return (
    <span
      className={cn(
        "font-mono text-[9.5px] uppercase tracking-[0.12em]",
        status === "pass" ? "text-moss" : status === "warn" ? "text-[#9a6329]" : "text-muted",
      )}
    >
      {text}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* small bits                                                          */
/* ------------------------------------------------------------------ */

export function DotSeparator() {
  return <span className="text-line-strong">/</span>;
}

export function MetaRow({
  label,
  value,
  mono = true,
}: {
  label: ReactNode;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-[11px]">
      <span className="text-muted">{label}</span>
      <span className={cn("text-ink-soft", mono && "font-mono text-[10.5px]")}>{value}</span>
    </div>
  );
}

export function ProgressBar({
  value,
  tone = "lime",
  className,
}: {
  value: number;
  tone?: "lime" | "ink" | "sky";
  className?: string;
}) {
  return (
    <div className={cn("h-1 w-full overflow-hidden rounded-full bg-line/70", className)}>
      <div
        className={cn(
          "h-full rounded-full transition-all duration-700",
          tone === "lime" && "bg-lime-deep",
          tone === "ink" && "bg-ink",
          tone === "sky" && "bg-[#7ba9cc]",
        )}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}
