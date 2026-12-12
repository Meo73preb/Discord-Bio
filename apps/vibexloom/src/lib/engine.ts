/**
 * Engine facade — the single seam between the React UI and the obfuscated
 * Python engine running inside the hidden Pyodide iframe.
 *
 * All loom logic (DAG build, lowering, shards, checks, benchmarks) lives in
 * python/src/ (hidden behind the build-time SHA-256 manifest). This module
 * does no engine work of its own; it only renders JSON-safe results from the
 * iframe back into React state.
 */
import { useCallback } from "react";
import { usePyBridge, type PyBridgeInvokeOptions } from "@/lib/pyBridge";
import type {
  BenchmarkRow,
  Coverage,
  LoomCheck,
  LoomOptions,
  LoomResult,
  SelfTestReport,
} from "@/lib/types";

export type EngineInvoke = <T = unknown>(
  method: string,
  payload?: unknown,
  opts?: PyBridgeInvokeOptions,
) => Promise<T>;

export interface Engine {
  /** Attach this to the single <iframe src="/vibexloom-loader/" /> element. */
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  ready: boolean;
  error: string | null;
  invoke: EngineInvoke;
  generate: (source: string, options: LoomOptions) => Promise<LoomResult>;
  getCoverage: (source: string) => Promise<Coverage>;
  buildChecks: (result: LoomResult) => Promise<LoomCheck[]>;
  runSelfTest: (source: string, options: LoomOptions, count?: number) => Promise<SelfTestReport>;
  runBenchmark: (source: string, options: LoomOptions, count?: number) => Promise<BenchmarkRow[]>;
}

export function useEngine(): Engine {
  const { iframeRef, invoke, ready, error } = usePyBridge();

  const generate = useCallback(
    (source: string, options: LoomOptions) =>
      invoke<LoomResult>("generate", { source, options }),
    [invoke],
  );
  const getCoverage = useCallback(
    (source: string) => invoke<Coverage>("getCoverage", { source }),
    [invoke],
  );
  const buildChecks = useCallback(
    (result: LoomResult) => invoke<LoomCheck[]>("buildChecks", { result }),
    [invoke],
  );
  const runSelfTest = useCallback(
    (source: string, options: LoomOptions, count = 3) =>
      invoke<SelfTestReport>("runSelfTest", { source, options, count }),
    [invoke],
  );
  const runBenchmark = useCallback(
    (source: string, options: LoomOptions, count = 6) =>
      invoke<BenchmarkRow[]>("runBenchmark", { source, options, count }),
    [invoke],
  );

  return {
    iframeRef,
    ready,
    error,
    invoke,
    generate,
    getCoverage,
    buildChecks,
    runSelfTest,
    runBenchmark,
  };
}
