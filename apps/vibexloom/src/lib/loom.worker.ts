import { generate, type LoomOptions, type LoomResult } from "./loom";

interface GenerateRequest {
  requestId: number;
  source: string;
  options: LoomOptions;
}

interface GenerateResponse {
  requestId: number;
  elapsedMs: number;
  result?: LoomResult;
  error?: string;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<GenerateRequest>) => void) | null;
  postMessage: (message: GenerateResponse) => void;
};

workerScope.onmessage = (event) => {
  const started = performance.now();
  const { requestId, source, options } = event.data;
  try {
    const result = generate(source, options);
    workerScope.postMessage({ requestId, result, elapsedMs: performance.now() - started });
  } catch (error) {
    workerScope.postMessage({
      requestId,
      error: error instanceof Error ? error.message : String(error),
      elapsedMs: performance.now() - started,
    });
  }
};
