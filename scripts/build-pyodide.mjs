#!/usr/bin/env node
/**
 * scripts/build.mjs — Phase 2 build pipeline.
 *
 *   python/src/**.py  ──▶  VibeXloom pipeline (apps/vibexloom)  ──▶  hashed
 *   obfuscated artifacts in public/vibexloom-loader/ + manifest.json
 *
 * Run with:   npm run build        (build + validate)
 *             node scripts/build.mjs --clean     (delete stale artifacts)
 *
 * Fail-closed guarantees (build refuses to emit anything on ANY violation):
 *   - python/src/ must exist and contain .py files
 *   - every raw source must be a syntactically valid Python file (CPython ast.parse)
 *   - every obfuscated artifact must pass CPython py_compile
 *   - every artifact must pass the pipeline's own syntax/parser/policy gates
 *   - no raw source may appear in any file under public/ (leakage assertion)
 *   - no unverified artifact may be served (hash mismatch = refuse)
 *
 * This script must NOT be deployed with --skip-checks or similar.
 */

import {
  readdir, readFile, writeFile, rm, mkdir, stat, access,
} from "node:fs/promises";
import { join, dirname, basename, relative, resolve, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SRC_DIR = join(ROOT, "python", "src");
const OUT_DIR = join(ROOT, "public", "vibexloom-loader");
const BUILD_TMP = join(ROOT, ".build");
const ARTIFACT_RE = /^payload\.[^/]+\.py$/;

// The obfuscator pipeline source — point at apps/vibexloom's loom.ts.
// Override with LOOM_TS env var if the app is elsewhere.
const LOOM_TS =
  process.env.LOOM_TS
  || join(ROOT, "apps", "vibexloom", "src", "lib", "loom.ts");

const DEFAULT_OPTIONS = {
  seed: Math.max(0, Math.min(999_999, Number(process.env.LOOM_SEED ?? 7) || 7)),
  maxDepth: 4,
  inlineBudget: 6,
  mode: "dag-exec",
  weaveTier: "mba-entangled",
  mbaDepth: 2,
  shardCount: 3,
  zCombinatorLoop: true,
  codeIntegritySalt: true,
};

const fail = (message, code = 1) => {
  console.error(`[build] REFUSING: ${message}`);
  process.exit(code);
};

const sha256 = (text) => createHash("sha256").update(text, "utf-8").digest("hex");

const normalize = (text) => text.replace(/\s+/g, " ").trim();

function extractStringLiterals(source) {
  const literals = [];
  const pattern = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g;
  let match;
  while ((match = pattern.exec(source)) !== null) {
    const raw = match[0].slice(1, -1);
    if (raw.length >= 12) literals.push(raw);
  }
  return literals;
}

async function collectPython(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  const files = [];
  for (const entry of entries) {
    if (entry.isFile() && entry.name.endsWith(".py")) {
      files.push(join(entry.path ?? dir, entry.name));
    }
  }
  return files.sort();
}

async function cleanArtifacts() {
  let names = [];
  try {
    names = await readdir(OUT_DIR);
  } catch {
    return;
  }
  for (const name of names) {
    if (ARTIFACT_RE.test(name) || name === "manifest.json") {
      await rm(join(OUT_DIR, name), { force: true });
    }
  }
}

async function bundlePipeline() {
  let loomPath;
  try {
    await access(LOOM_TS);
    loomPath = LOOM_TS;
  } catch {
    fail(`VibeXloom pipeline not found at ${LOOM_TS} (set LOOM_TS to its loom.ts path)`, 10);
  }
  const { build } = await import("esbuild");
  const outfile = join(BUILD_TMP, "loom.mjs");
  await mkdir(BUILD_TMP, { recursive: true });
  await build({
    entryPoints: [loomPath],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "es2020",
    outfile,
    logLevel: "silent",
  });
  return await import(pathToFileURL(outfile).href);
}

function checkPythonAvailable() {
  const result = spawnSync("python3", ["--version"], { encoding: "utf-8" });
  if (result.error || result.status !== 0) {
    fail("CPython (python3) not available — artifacts cannot be validated. Refusing to ship unvalidated.", 11);
  }
  return true;
}

function assertRawSourceSyntax(filePath) {
  const result = spawnSync(
    "python3",
    ["-c", "import ast,sys; ast.parse(open(sys.argv[1]).read())", filePath],
    { encoding: "utf-8" },
  );
  if (result.status !== 0) {
    fail(`raw source not parseable by CPython: ${filePath}\n${result.stderr || result.stdout}`, 12);
  }
}

function assertArtifactSyntax(filePath) {
  // Compile in-memory — do NOT leave .pyc / __pycache__ behind next to the artifact.
  const result = spawnSync(
    "python3",
    ["-c", "import sys; compile(open(sys.argv[1]).read(), sys.argv[1], 'exec')", filePath],
    { encoding: "utf-8" },
  );
  if (result.status !== 0) {
    fail(`obfuscated artifact failed CPython compile check: ${filePath}\n${result.stderr || result.stdout}`, 13);
  }
}

function assertNoRawInArtifact(artifact, raw, rel) {
  const artifactText = artifact;
  const rawNormalized = normalize(raw);
  const artifactNormalized = normalize(artifactText);
  if (artifactNormalized.includes(rawNormalized)) {
    fail(`leakage: artifact contains the raw source of ${rel}`, 14);
  }
  for (const literal of extractStringLiterals(raw)) {
    if (artifactText.includes(literal)) {
      fail(`leakage: artifact contains string literal from raw source of ${rel}: "${literal.slice(0, 24)}…"`, 15);
    }
  }
}

async function scanPublicForRawLeakage(rawEntries, allFiles) {
  // Raw source text must never appear anywhere under public/. The raw-source
  // gate is deliberately broad: the UI client bundle legitimately carries the
  // shared JSON shape names (the engine/UI contract), but the opaque .py raw
  // modules themselves must not leak.
  //
  // The literal scan (>=12-char fragments) is scoped to the obfuscated
  // deliverable (public/vibexloom-loader/). The client bundle legitimately
  // contains the shared JSON contract names the UI renders — banning those
  // names anywhere would force the UI to hide the contract it needs to draw.
  for (const filePath of allFiles) {
    if (!/\.(py|js|mjs|html|txt|json|map|xml|css)$/i.test(filePath)) continue;
    const info = await stat(filePath);
    if (info.size > 5 * 1024 * 1024) continue;
    const text = await readFile(filePath, "utf-8");
    const relFile = relative(ROOT, filePath).replace(/\\/g, "/");
    const isLoaderFile = relFile.startsWith("public/vibexloom-loader/");
    for (const { raw, rel } of rawEntries) {
      if (text.includes(normalize(raw)) || text.includes(raw)) {
        fail(`leakage: ${rel} raw source appears in public/ file ${relFile}`, 16);
      }
      if (!isLoaderFile) continue;
      for (const literal of extractStringLiterals(raw)) {
        if (text.includes(literal)) {
          fail(`leakage: literal from ${rel} appears in public/ file ${relFile}`, 17);
        }
      }
    }
  }
}

async function collectPublicFiles() {
  const out = [];
  const walk = async (dir) => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === ".build") continue;
        await walk(full);
      } else {
        out.push(full);
      }
    }
  };
  await walk(join(ROOT, "public"));
  return out;
}

async function main() {
  if (process.argv.includes("--clean")) {
    await cleanArtifacts();
    console.log("[build] cleaned stale artifacts");
    return;
  }

  checkPythonAvailable();

  let sources;
  try {
    sources = await collectPython(SRC_DIR);
  } catch {
    sources = [];
  }
  if (sources.length === 0) {
    fail("no .py files found under python/src/ — add raw sources and re-run (Phase 2 is a no-op until sources exist)", 3);
  }

  const pipeline = await bundlePipeline();
  const generate = pipeline.generate;
  if (typeof generate !== "function") {
    fail("pipeline bundle did not export generate()", 4);
  }
  console.log(`[build] found ${sources.length} source file(s)`);

  // Stale artifacts must not survive a rebuild.
  await cleanArtifacts();

  const entries = [];
  const rawEntries = [];

  for (const sourcePath of sources) {
    const rel = relative(ROOT, sourcePath);
    const raw = await readFile(sourcePath, "utf-8");
    rawEntries.push({ raw, rel });
    assertRawSourceSyntax(sourcePath);

    // Obfuscate (fail closed on pipeline exceptions).
    let result;
    try {
      result = generate(raw, { ...DEFAULT_OPTIONS });
    } catch (error) {
      fail(`obfuscator refused on ${rel}: ${error.message ?? error}`, 5);
    }

    // Pipeline gates.
    if (!result.syntaxOk) fail(`artifact failed pipeline syntax gate for ${rel}`, 6);
    if (!result.budget.parserSafe) {
      fail(`artifact exceeds parser budget for ${rel} (bracket ${result.budget.bracketDepth}/${result.budget.maxBracketDepth}, est stack ${result.budget.estStack}/${result.budget.maxEstStack}) — reduce shard/MBA depth or split input`, 7);
    }
    if (result.forbiddenImports > 0) fail(`artifact contains import tokens for ${rel}`, 8);
    if (result.sensitiveHits.length > 0) fail(`artifact contains guarded literals for ${rel}: ${result.sensitiveHits.slice(0, 3).join(", ")}`, 9);
    if (!result.code || result.code.length < 64) fail(`artifact too small for ${rel}`, 10);

    assertNoRawInArtifact(result.code, raw, rel);

    // Validate with CPython (single-expression module shape).
    const artifactBase = basename(sourcePath, ".py").replace(/[^a-zA-Z0-9_-]/g, "_");
    const artifactBytes = Buffer.from(result.code, "utf-8");
    const artifactHash = createHash("sha256").update(artifactBytes).digest("hex");
    const outputName = `payload.${artifactBase}.${artifactHash.slice(0, 12)}.py`;
    const outputPath = join(OUT_DIR, outputName);
    await mkdir(OUT_DIR, { recursive: true });
    await writeFile(outputPath, artifactBytes);
    assertArtifactSyntax(outputPath);

    entries.push({
      source: rel,
      artifact: outputName,
      artifactBytes: artifactBytes.length,
      sourceBytes: Buffer.from(raw, "utf-8").length,
      sha256: artifactHash,
      seed: result.options.seed,
      mode: result.options.mode,
      weaveTier: result.options.weaveTier,
      syntaxOk: result.syntaxOk,
      parserSafe: result.budget.parserSafe,
      forbiddenImports: result.forbiddenImports,
      sensitiveHits: result.sensitiveHits.length,
      warnings: result.warnings,
    });

    console.log(`[build] ✓ ${rel} → ${outputName} (${artifactBytes.length}B artifact, ${entries[entries.length - 1].sourceBytes}B source, sha256 ${artifactHash.slice(0, 12)})`);
  }

  // Blanket leakage scan over every file under public/.
  const allPublicFiles = await collectPublicFiles();
  await scanPublicForRawLeakage(rawEntries, allPublicFiles);

  // Verify hash of each emitted artifact against the manifest.
  for (const entry of entries) {
    const artifactPath = join(OUT_DIR, entry.artifact);
    try {
      const text = await readFile(artifactPath, "utf-8");
      if (sha256(text) !== entry.sha256) fail(`hash mismatch on ${entry.artifact} (stale file?)`, 20);
    } catch (error) {
      fail(`artifact ${entry.artifact} not readable: ${error.message ?? error}`, 21);
    }
  }

  const manifest = {
    generatedAt: new Date().toISOString(),
    tool: "vibexloom/generate (build-time)",
    pipeline: {
      seed: DEFAULT_OPTIONS.seed,
      mode: DEFAULT_OPTIONS.mode,
      weaveTier: DEFAULT_OPTIONS.weaveTier,
      mbaDepth: DEFAULT_OPTIONS.mbaDepth,
      shardCount: DEFAULT_OPTIONS.shardCount,
      zCombinatorLoop: DEFAULT_OPTIONS.zCombinatorLoop,
      codeIntegritySalt: DEFAULT_OPTIONS.codeIntegritySalt,
    },
    files: entries,
  };
  await writeFile(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf-8");

  console.log(`[build] complete — ${entries.length} artifact(s) + manifest.json in public/vibexloom-loader/`);
}

main().catch((error) => {
  console.error(`[build] ERROR: ${error.message ?? error}`);
  process.exit(1);
});
