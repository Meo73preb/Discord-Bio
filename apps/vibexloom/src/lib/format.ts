/**
 * Tiny display helpers (non-engine; pure TS).
 * The engine's own formatBytes/randomSeed live in the obfuscated Python
 * engine and are used inside the Python pipeline; the UI keeps the same
 * one-line contract for display.
 */

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 999) + 1;
}
