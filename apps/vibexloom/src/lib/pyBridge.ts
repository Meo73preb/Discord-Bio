import { useCallback, useEffect, useRef, useState } from "react";

/**
 * pyBridge — Thin RPC bridge between the React UI and the Pyodide iframe.
 *
 * Architecture: the loader page /vibexloom-loader/ runs Pyodide + the
 * obfuscated Python engine. It never runs in this page's CSP — the iframe is
 * the only surface that loads Pyodide. This file only:
 *   - renders a hidden iframe,
 *   - listens for same-origin postMessage from the iframe,
 *   - sends JSON-safe RPC commands and awaits the reply (with a timeout).
 *
 * Strict rules enforced here:
 *   - Only messages with the RPC envelope ({ __VXL_RPC__: true }) are processed.
 *   - event.origin must equal this page's origin; event.source must equal
 *     the iframe's contentWindow (no third-party sources).
 *   - If the iframe signals an error or never becomes ready, invoke() rejects.
 *   - Only JSON-safe payloads cross the boundary (strings, numbers, arrays, plain objects).
 */

export interface PyBridgeInvokeOptions {
  /** Hard cap per call. Defaults to 60s to tolerate first-run Pyodide downloads. */
  timeoutMs?: number;
}

export interface PyBridge {
  /** Dispatches a request; resolves with the same JSON-safe shape the engine returns. */
  invoke<T = unknown>(method: string, payload?: unknown, opts?: PyBridgeInvokeOptions): Promise<T>;
  /** Resolves when the iframe reports ready; rejects on loader error or timeout. */
  waitReady(timeoutMs?: number): Promise<void>;
  /** Whether the iframe has reported ready. */
  ready: boolean;
  /** Last loader error, if any. */
  error: string | null;
  /** Stops all listeners and pending timers. */
  dispose(): void;
}

const RPC_KIND = "__VXL_RPC__";
const DEFAULT_TIMEOUT_MS = 60_000;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: number;
}

function createId(): string {
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function attachPyBridge(iframe: HTMLIFrameElement): PyBridge {
  let ready = false;
  let readyError: string | null = null;
  let disposed = false;
  let readinessWaiters = new Map<string, { resolve: () => void; reject: (reason: Error) => void }>();
  const pending = new Map<string, PendingCall>();

  const handleMessage = (event: MessageEvent) => {
    if (disposed) return;
    // Strict origin & source checks — the parent is the only trusted source.
    if (event.origin !== window.location.origin) return;
    if (event.source !== iframe.contentWindow) return;
    const data = event.data as Record<string, unknown> | null;
    if (!data || data[RPC_KIND] !== true) return;

    if (data.kind === "ready") {
      ready = true;
      for (const waiter of readinessWaiters.values()) waiter.resolve();
      readinessWaiters.clear();
      return;
    }
    if (data.kind === "error") {
      const message = typeof data.error === "string" ? data.error : "loader failed";
      readyError = message;
      ready = false;
      for (const waiter of readinessWaiters.values()) waiter.reject(new Error(message));
      readinessWaiters.clear();
      return;
    }

    if (typeof data.requestId === "string") {
      const entry = pending.get(data.requestId);
      if (!entry) return;
      pending.delete(data.requestId);
      clearTimeout(entry.timer);
      if (data.ok === true) {
        // The engine serializes its result as a JSON string across the
        // postMessage boundary — parse it back into the plain shape.
        const raw = data.result;
        if (typeof raw === "string") {
          try {
            entry.resolve(JSON.parse(raw));
            return;
          } catch {
            entry.resolve(raw);
            return;
          }
        }
        entry.resolve(raw);
      } else {
        entry.reject(new Error(typeof data.error === "string" ? data.error : "engine error"));
      }
    }
  };
  window.addEventListener("message", handleMessage);

  function waitReady(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<void> {
    if (ready) return Promise.resolve();
    if (readyError) return Promise.reject(new Error(readyError));
    return new Promise<void>((resolve, reject) => {
      const id = createId();
      readinessWaiters.set(id, { resolve, reject });
      window.setTimeout(() => {
        if (readinessWaiters.has(id)) {
          readinessWaiters.delete(id);
          reject(new Error("iframe not ready in time"));
        }
      }, timeoutMs);
    });
  }

  function invoke<T = unknown>(method: string, payload?: unknown, opts: PyBridgeInvokeOptions = {}): Promise<T> {
    if (disposed) return Promise.reject(new Error("bridge disposed"));
    const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    return waitReady(timeoutMs).then(
      () =>
        new Promise<T>((resolve, reject) => {
          const requestId = createId();
          const timer = window.setTimeout(() => {
            const entry = pending.get(requestId);
            if (entry) {
              pending.delete(requestId);
              reject(new Error("RPC timeout for method: " + method));
            }
          }, timeoutMs);
          pending.set(requestId, {
            resolve: (v) => resolve(v as T),
            reject,
            timer,
          });
          (iframe.contentWindow as Window | null)?.postMessage(
            {
              __VXL_RPC__: true,
              kind: "invoke",
              requestId,
              method,
              payload: payload === undefined ? null : payload,
            },
            window.location.origin,
          );
        }),
    );
  }

  return {
    invoke,
    waitReady,
    get ready() {
      return ready;
    },
    get error() {
      return readyError;
    },
    dispose() {
      disposed = true;
      window.removeEventListener("message", handleMessage);
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(new Error("bridge disposed"));
      }
      pending.clear();
      for (const waiter of readinessWaiters.values()) waiter.reject(new Error("bridge disposed"));
      readinessWaiters.clear();
    },
  };
}

/**
 * React hook — mounts the bridge against a hidden iframe.
 *
 * The returned `iframeRef` must be attached to the <iframe> element whose
 * src points at /vibexloom-loader/. The iframe is NOT rendered by this hook;
 * the caller owns the element.
 */
export function usePyBridge() {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeRef = useRef<PyBridge | null>(null);
  const [state, setState] = useState<{ ready: boolean; error: string | null }>({
    ready: false,
    error: null,
  });

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const bridge = attachPyBridge(iframe);
    bridgeRef.current = bridge;
    const poll = window.setInterval(() => {
      const current = bridgeRef.current;
      if (!current) return;
      const ready = current.ready;
      const error = current.error;
      setState((previous) =>
        previous.ready === ready && previous.error === error ? previous : { ready, error },
      );
    }, 200);
    return () => {
      window.clearInterval(poll);
      bridge.dispose();
      bridgeRef.current = null;
    };
  }, []);

  const invoke = useCallback(
    <T = unknown>(method: string, payload?: unknown, opts?: PyBridgeInvokeOptions): Promise<T> => {
      const bridge = bridgeRef.current;
      if (!bridge) return Promise.reject(new Error("bridge unavailable"));
      return bridge.invoke<T>(method, payload, opts);
    },
    [],
  );

  return {
    iframeRef,
    invoke,
    ready: state.ready,
    error: state.error,
  };
}
