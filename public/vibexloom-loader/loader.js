// loader.js — tiny plumbing ONLY (manifest-driven + RPC dispatch).
//
// This is intentionally NOT the original app logic. It:
//   1. waits for loadPyodide() to appear (from the pinned CDN runtime),
//   2. fetches manifest.json (emitted by the build pipeline at build time),
//   3. fetches each hashed, obfuscated artifact listed in the manifest,
//   4. verifies the SHA-256 of each artifact against the manifest (fail closed),
//   5. runs each artifact with Pyodide in order (artifacts register their
//      exports into window.__VXL_ENGINE__ as a side effect),
//   6. signals readiness to the parent page,
//   7. dispatches postMessage RPC commands from the parent to
//      window.__VXL_ENGINE__[method] and relays the result safely.
//
// All application logic lives in the payload files (obfuscated at build time),
// never here.

(function boot() {
  const status = document.getElementById("status");
  const RPC_KIND = "__VXL_RPC__";

  function postToParent(message) {
    try {
      window.parent.postMessage(message, window.location.origin);
    } catch (error) {
      console.error("[loader] could not post to parent", error);
    }
  }

  function isSameOriginMessage(event) {
    return (
      event.origin === window.location.origin &&
      event.source === window.parent
    );
  }

  function rpcOk(requestId, result) {
    postToParent({
      __VXL_RPC__: true,
      requestId,
      ok: true,
      result: result === undefined ? null : result,
    });
  }

  function rpcError(requestId, error) {
    postToParent({
      __VXL_RPC__: true,
      requestId,
      ok: false,
      error: typeof error === "string" ? error : (error && error.message ? error.message : String(error)),
    });
  }

  async function sha256Of(text) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  function handleRpc(event) {
    const message = event.data;
    if (!isSameOriginMessage(event)) return;
    if (!message || message.__VXL_RPC__ !== true) return;
    if (message.kind === "ready") return; // ignore ready ack from parent; not used
    if (message.kind !== "invoke") return;
    if (typeof message.requestId !== "string" || !message.requestId) return;
    if (typeof message.method !== "string" || !message.method) return;

    const engine = window.__VXL_ENGINE__;
    const method = message.method;
    try {
      if (!engine || typeof engine[method] !== "function") {
        throw new Error("unknown method: " + method);
      }
      // Call the registered Python function synchronously. The payload is
      // plain JSON-safe data by design (strings, numbers, arrays) — the
      // caller must not pass DOM nodes or large object graphs.
      const result = engine[method](message.payload === undefined ? null : message.payload);
      // Ship a JSON string, always: postMessage structured-clone cannot carry
      // PyProxy values. Serialize once — the parent parses the JSON back.
      const resultJson = serializeResult(result);
      rpcOk(message.requestId, resultJson === undefined || resultJson === null ? null : resultJson);
    } catch (error) {
      rpcError(message.requestId, error);
    }
  }

  function serializeResult(result) {
    if (result === undefined || result === null) return null;
    if (typeof result === "string" || typeof result === "number" || typeof result === "boolean") return result;
    try {
      if (result !== null && typeof result === "object" && typeof result.toJs === "function") {
        return JSON.stringify(result.toJs());
      }
    } catch (toJsError) {
      // Fall through to the plain JSON stringify of whatever remains.
    }
    try {
      return JSON.stringify(result);
    } catch (stringifyError) {
      return String(result);
    }
  }

  window.addEventListener("message", handleRpc);

  // Initialize the Python-exported namespace before any artifact runs.
  // Registration is attribute-assignment based (__VXL_ENGINE__.foo = fn),
  // which requires a plain JS object to exist.
  window.__VXL_ENGINE__ = {};

  async function start() {
    try {
      status.textContent = "Waiting for Pyodide runtime…";
      if (typeof loadPyodide !== "function") {
        throw new Error("Pyodide runtime failed to load (network or CSP).");
      }
      const pyodide = await loadPyodide();

      // Initialize/reset the exported-exports namespace before running artifacts.
      window.__VXL_ENGINE__ = {};

      status.textContent = "Fetching build manifest…";
      const manifestResponse = await fetch("./manifest.json", { cache: "no-cache" });
      if (!manifestResponse.ok) {
        throw new Error("manifest.json unavailable (" + manifestResponse.status + ") — run the build first.");
      }
      const manifest = await manifestResponse.json();
      const files = Array.isArray(manifest.files) ? manifest.files : [];
      if (files.length === 0) {
        throw new Error("manifest.json lists no artifacts — nothing to execute.");
      }

      status.textContent = "Fetching " + files.length + " artifact(s)…";
      for (const entry of files) {
        if (!entry || !entry.artifact || !entry.sha256) {
          throw new Error("manifest entry malformed: " + JSON.stringify(entry));
        }
        const artifactResponse = await fetch("./" + entry.artifact, { cache: "no-cache" });
        if (!artifactResponse.ok) {
          throw new Error("artifact unavailable: " + entry.artifact + " (" + artifactResponse.status + ")");
        }
        const code = await artifactResponse.text();
        if (!code || code.length < 64) {
          throw new Error("artifact looks unusable: " + entry.artifact);
        }
        const hash = await sha256Of(code);
        if (hash !== entry.sha256) {
          throw new Error("hash mismatch for " + entry.artifact + " — refusing to run.");
        }

        status.textContent = "Executing " + entry.artifact + "…";
        await pyodide.runPythonAsync(code);
      }

      const engine = window.__VXL_ENGINE__;
      if (!engine || Object.keys(engine).length === 0) {
        throw new Error("engine did not register any exports — check the payload sources.");
      }

      status.textContent = "Ready · " + files.length + " artifact(s) · " + Object.keys(engine).length + " export(s)";
      postToParent({ __VXL_RPC__: true, kind: "ready", ready: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      status.textContent = "Error: " + message;
      console.error(error);
      postToParent({ __VXL_RPC__: true, kind: "error", ready: false, error: message });
    }
  }

  start();
})();
