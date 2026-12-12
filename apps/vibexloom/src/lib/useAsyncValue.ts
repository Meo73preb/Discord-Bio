import { useEffect, useState } from "react";

/**
 * Run an async call and expose { value, error, running }.
 * Re-runs when any dependency changes; cancels stale results.
 */
export function useAsyncValue<T>(fn: () => Promise<T>, deps: readonly unknown[]) {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setRunning(true);
    setError(null);
    fn()
      .then((next) => {
        if (!cancelled) setValue(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setRunning(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { value, error, running };
}
