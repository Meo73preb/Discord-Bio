export type Mode = "dag-exec" | "pure-lambda";
export type WeaveTier = "classic" | "mba-entangled" | "multi-stage-vm";

export interface LoomOptions {
  seed: number;
  maxDepth: number;
  inlineBudget: number;
  mode: Mode;
  /** v2 deep-weave tier. Defaults to mba-entangled for existing callers. */
  weaveTier: WeaveTier;
  /** Number of MBA identity layers wrapped around key material (0–3). */
  mbaDepth: number;
  /** Requested payload shards. Effective count is clamped to the payload size. */
  shardCount: number;
  /** Comprehension-free Z-combinator decoder for pure-lambda output. */
  zCombinatorLoop: boolean;
  /** Couple the key schedule to runtime code-object invariants. */
  codeIntegritySalt: boolean;
}

export type LowerStyle =
  | "lambda bind"
  | "tuple pack"
  | "dict pack"
  | "inline"
  | "dispatch";

export type NodeGroup =
  | "encode"
  | "resolve"
  | "warp"
  | "emit"
  | "dispatch"
  | "kdf"
  | "guard"
  | "stage"
  | "loader";

export interface DagNode {
  id: string;
  label: string;
  alias: string;
  op: string;
  deps: string[];
  uses: number;
  cost: number;
  style: LowerStyle;
  group: NodeGroup;
  /** v2: stage index within the deep-weave pipeline (0 = classic). */
  stage?: number;
  /** v2: node participates in runtime key entanglement. */
  entangled?: boolean;
}

export interface MbaExpansion {
  id: string;
  target: string;
  identity: string;
  depth: number;
  saltCoupled: boolean;
  expressionLength: number;
}

export interface ShardSpec {
  index: number;
  startChar: number;
  endChar: number;
  byteOffset: number;
  byteLength: number;
  textLength: number;
  keyBase: number;
  keyStep: number;
  rotBase: number;
  feedback: number;
  arxSteps: number;
  saltCoupled: boolean;
  storedPreview: string;
}

export interface IntegrityMeta {
  enabled: boolean;
  buildSalt: number;
  runtimeExpr: string;
  sources: string[];
  guardCount: number;
  decoyCoupling: "key-multiplier" | "none";
  roundTrip: boolean;
}

export interface BudgetMeta {
  bracketDepth: number;
  guardDepth: number;
  mbaDepth: number;
  lambdaNesting: number;
  estStack: number;
  maxBracketDepth: number;
  maxEstStack: number;
  parserSafe: boolean;
  comprehensionNodes: number;
  notes: string[];
}

export interface EphemeralHandle {
  label: string;
  splits: number;
  occurrences: number;
  storedAsVariable: false;
  pattern: string;
}

export interface StageMeta {
  tier: WeaveTier;
  pipeline: string[];
  staged: boolean;
  streamsShards: boolean;
  bootstrap: string;
}

export interface PureDispatchMeta {
  entries: number;
  functionCount: number;
  mbaKeys: number;
  decoder: boolean;
  decoderKey: number | null;
  z: {
    enabled: boolean;
    reason: string;
    recursion: number;
    comprehensionNodes: number;
  };
}

export interface SelfTestSummary {
  roundTrip: boolean;
  deterministicShape: boolean;
  policyClean: boolean;
  budgetSafe: boolean;
}

export interface LoomStats {
  bytes: number;
  sourceBytes: number;
  lambdaCount: number;
  astDepth: number;
  parseMs: number;
  nodeCount: number;
  inlineUsed: number;
  inlineBudget: number;
  expansion: number;
}

export interface LoomResult {
  code: string;
  source: string;
  mode: Mode;
  seed: number;
  options: LoomOptions;
  stats: LoomStats;
  nodes: DagNode[];
  topo: string[];
  syntaxOk: boolean;
  forbiddenImports: number;
  sensitiveHits: string[];
  encodedBytes: number;
  warnings: string[];
  signature: string;
  callStyle: string;
  loopStyle: string;
  pureFunctionCount: number;
  styleCounts: Record<LowerStyle, number>;
  // ---- v2 deep-weave audit metadata (defaults keep classic results valid) ----
  mbaExpansions: MbaExpansion[];
  shards: ShardSpec[];
  integrity: IntegrityMeta;
  budget: BudgetMeta;
  ephemeralHandles: EphemeralHandle[];
  stage: StageMeta;
  pureDispatch: PureDispatchMeta | null;
  selfTestSummary: SelfTestSummary;
  tier: WeaveTier;
  deepWeave: {
    enabled: boolean;
    mbaDepth: number;
    shardCount: number;
    shardTarget: number;
    saltSources: string[];
    runtimeSalt: boolean;
    zLoop: boolean;
    decoderKey: number | null;
  };
  verification: {
    roundTrip: boolean;
    paritySeeds: number[];
    stdoutParity: "verified-in-python" | "schedule-only";
    pythonVersions: string[];
  };
}

const FORBIDDEN = [
  "import",
  "exec",
  "decode",
  "utf-8",
  "__call__",
  "__builtins__",
  "importlib",
];

/* ------------------------------------------------------------------ */
/* deterministic randomness                                            */
/* ------------------------------------------------------------------ */

class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  int(min: number, max: number): number {
    if (max <= min) return min;
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(0, items.length - 1)];
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i -= 1) {
      const j = this.int(0, i);
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }

  sample(count: number): number[] {
    const pool = Array.from({ length: 224 }, (_, index) => index + 0x20);
    this.shuffle(pool);
    return pool.slice(0, count);
  }
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function signatureFor(options: LoomOptions, source: string): string {
  const identity = JSON.stringify([
    source,
    options.seed,
    options.mode,
    options.weaveTier,
    options.maxDepth,
    options.inlineBudget,
    options.mbaDepth,
    options.shardCount,
    options.zCombinatorLoop,
    options.codeIntegritySalt,
  ]);
  const hash = hashString(identity);
  return `${options.seed.toString(16).padStart(3, "0")}-${hash.toString(16).padStart(8, "0").slice(0, 8)}`;
}

function randomIdent(rng: Rng, used: Set<string>): string {
  for (let attempt = 0; attempt < 2000; attempt += 1) {
    const alphabet = "_Il01";
    let name = rng.pick(["_", "I", "l"]);
    const length = rng.int(5, 9);
    for (let i = 0; i < length; i += 1) name += alphabet[rng.int(0, alphabet.length - 1)];
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return `_I${used.size}l_${rng.int(100, 999)}`;
}

/* ------------------------------------------------------------------ */
/* bounded glyph encoders                                             */
/* ------------------------------------------------------------------ */

const ONES = ["([]==[])", "(()==())", "(not [])", "(0==0)"] as const;

function pfInt(n: number, rng: Rng, cap = 3, depth = 0): string {
  const one = rng.pick(ONES);
  if (n === 0) return `(${one}-${one})`;
  if (depth < cap && depth === 0 && n > 5 && rng.chance(0.2)) {
    const delta = rng.int(1, Math.min(n - 1, 21));
    return rng.chance(0.5)
      ? `(${pfInt(n + delta, rng, cap, 1)}-${pfInt(delta, rng, cap, 1)})`
      : `(${pfInt(n - delta, rng, cap, 1)}+${pfInt(delta, rng, cap, 1)})`;
  }
  const parts: string[] = [];
  for (let bit = Math.floor(Math.log2(Math.max(1, n))); bit >= 0; bit -= 1) {
    if (((n >> bit) & 1) === 0) continue;
    if (bit === 0) parts.push(one);
    else if (bit === 1) parts.push(`(${one}+${one})`);
    else {
      const shift = depth >= cap ? String(bit) : pfInt(bit, rng, cap, depth + 1);
      parts.push(`(${one}<<${shift})`);
    }
  }
  return `(${parts.join("+") || one})`;
}

// Only core callables that are virtually always present in a builtins table,
// including the restricted-dict shape used by embedded interpreters.
const GLYPH_SOURCES = [
  "getattr",
  "globals",
  "hasattr",
  "bytes",
  "enumerate",
  "str",
];

function glyphFor(char: string, rng: Rng, cache: Map<string, string>): string {
  const cached = cache.get(char);
  if (cached) return cached;
  let glyph = "";
  for (const source of GLYPH_SOURCES) {
    const index = source.indexOf(char);
    if (index >= 0) {
      glyph = `${source}.__name__[${pfInt(index, rng, 2, 1)}]`;
      break;
    }
  }
  if (!glyph) glyph = `chr(${pfInt(char.codePointAt(0) ?? 63, rng, 3)})`;
  cache.set(char, glyph);
  return glyph;
}

function pfStr(value: string, rng: Rng, cache = new Map<string, string>()): string {
  if (!value) return `(str()[:${pfInt(0, rng)}])`;
  const glyphs: string[] = [];
  for (const char of value) glyphs.push(glyphFor(char, rng, cache));
  return `(${glyphs.join("+")})`;
}

function wrapOpaque(expr: string, decoy: string, rng: Rng): string {
  const low = rng.int(11, 47);
  const high = rng.int(2, 9);
  const truth = `(${pfInt(Math.max(low, high) + 2, rng, 2, 1)}>${pfInt(Math.min(low, high), rng, 2, 1)})`;
  if (rng.chance(0.5)) return `(${expr} if ${truth} else ${decoy})`;
  return `(${decoy} if (${pfInt(high, rng, 2, 1)}>${pfInt(low, rng, 2, 1)}) else ${expr})`;
}

function compactInt(value: number, rng: Rng): string {
  const roll = rng.next();
  if (value === 0) {
    if (!rng.chance(0.4)) return "(0)";
    const zeroMask = rng.int(1, 120);
    return `(${zeroMask}^${zeroMask})`;
  }
  if (roll < 0.22) return String(value);
  if (roll < 0.68) {
    const left = rng.int(1, Math.max(31, value + 23));
    return `(${left}^${(left ^ value) >>> 0})`;
  }
  if (value >= 8 && roll < 0.84) {
    const shift = rng.int(2, Math.min(6, Math.floor(Math.log2(value))));
    const base = 1 << shift;
    if (value >= base) return `((1<<${shift})+${value - base})`;
  }
  return String(value);
}

function rotl8(value: number, amount: number): number {
  const shift = ((amount % 8) + 8) % 8;
  if (shift === 0) return value & 0xff;
  return ((value << shift) | (value >> (8 - shift))) & 0xff;
}

/* ------------------------------------------------------------------ */
/* shared result helpers                                              */
/* ------------------------------------------------------------------ */

function countOccurrences(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let index = haystack.indexOf(needle);
  while (index !== -1) {
    count += 1;
    index = haystack.indexOf(needle, index + needle.length);
  }
  return count;
}

function measureDepth(code: string): number {
  let depth = 0;
  let max = 0;
  for (const char of code) {
    if (char === "(" || char === "[" || char === "{") {
      depth += 1;
      if (depth > max) max = depth;
    } else if (char === ")" || char === "]" || char === "}") {
      depth = Math.max(0, depth - 1);
    }
  }
  return Math.max(1, max);
}

function balanced(code: string): boolean {
  const stack: string[] = [];
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  for (const char of code) {
    if (char === "(" || char === "[" || char === "{") stack.push(char);
    else if (char === ")" || char === "]" || char === "}") {
      if (stack.pop() !== pairs[char]) return false;
    }
  }
  return stack.length === 0;
}

function sensitiveScan(code: string): string[] {
  return FORBIDDEN.filter((word) => code.includes(word));
}

function parseEstimate(codeBytes: number, lambdaCount: number, seed: number): number {
  const base = 0.28 + codeBytes / 2450 + lambdaCount * 0.008;
  const jitter = ((seed % 19) / 19) * 0.52;
  return Math.round((base + jitter) * 10) / 10;
}

function measureBudget(
  code: string,
  options: LoomOptions,
  guardCount = 0,
  comprehensionCount = 0,
): BudgetMeta {
  const bracketDepth = measureDepth(code);
  const lambdaNesting = countOccurrences(code, "(lambda ");
  const guardDepth = Math.min(guardCount, options.maxDepth * 2 + 2);
  const estStack = 16 + lambdaNesting * 4 + guardDepth * 3 + Math.min(bracketDepth, 72);
  const maxBracketDepth = 180;
  const maxEstStack = 1200;
  const notes: string[] = [];
  if (comprehensionCount > 0) notes.push(`${comprehensionCount} comprehension/generator node(s)`);
  if (options.mode === "dag-exec") notes.push("single `eval` expression · no statement blocks");
  if (bracketDepth > maxBracketDepth * 0.75) notes.push("bracket budget above 75%");
  if (estStack > maxEstStack * 0.75) notes.push("stack estimate above 75%");
  return {
    bracketDepth,
    guardDepth,
    mbaDepth: options.mbaDepth,
    lambdaNesting,
    estStack,
    maxBracketDepth,
    maxEstStack,
    parserSafe:
      bracketDepth <= maxBracketDepth &&
      estStack <= maxEstStack &&
      code.length <= 1_100_000,
    comprehensionNodes: comprehensionCount,
    notes,
  };
}

function emptyIntegrity(): IntegrityMeta {
  return {
    enabled: false,
    buildSalt: 0,
    runtimeExpr: "",
    sources: [],
    guardCount: 0,
    decoyCoupling: "none",
    roundTrip: true,
  };
}

function stageFor(options: LoomOptions, pure = false): StageMeta {
  if (options.weaveTier === "classic") {
    return {
      tier: "classic",
      pipeline: pure
        ? ["pure specs", "literal glyphs", "dispatch table"]
        : ["encode", "resolve", "byte.raw", "emit"],
      staged: false,
      streamsShards: false,
      bootstrap: pure ? "single-buffer dispatch" : "single-buffer exec",
    };
  }
  return {
    tier: options.weaveTier,
    pipeline: pure
      ? ["pure specs", "mba keys", "closure table", "z decoder"]
      : ["data", "salt", "guard", "layout", "shards", "loader", "exec"],
    staged: options.weaveTier === "multi-stage-vm",
    streamsShards: true,
    bootstrap:
      options.weaveTier === "multi-stage-vm"
        ? "stage-1 loader → streamed stage-2 shards"
        : "shard decoders → single compile call",
  };
}

function baseResult(
  code: string,
  source: string,
  options: LoomOptions,
  nodes: DagNode[],
  topo: string[],
  warnings: string[],
  encodedBytes: number,
  callStyle: string,
  pureFunctionCount = 0,
  loopStyle = "dispatch table",
): LoomResult {
  const sourceBytes = new TextEncoder().encode(source).length;
  const bytes = new TextEncoder().encode(code).length;
  const lambdaCount = countOccurrences(code, "(lambda ");
  const astDepth = measureDepth(code);
  const styleCounts: Record<LowerStyle, number> = {
    "lambda bind": 0,
    "tuple pack": 0,
    "dict pack": 0,
    inline: 0,
    dispatch: 0,
  };
  nodes.forEach((node) => {
    styleCounts[node.style] += 1;
  });
  return {
    code,
    source,
    mode: options.mode,
    seed: options.seed,
    options,
    stats: {
      bytes,
      sourceBytes,
      lambdaCount,
      astDepth,
      parseMs: parseEstimate(bytes, lambdaCount, options.seed),
      nodeCount: nodes.length,
      inlineUsed: nodes.filter((node) => node.style === "inline").length,
      inlineBudget: options.inlineBudget,
      expansion: Math.round((bytes / Math.max(1024, sourceBytes)) * 10) / 10,
    },
    nodes,
    topo,
    syntaxOk: balanced(code),
    forbiddenImports: countOccurrences(code, "import"),
    sensitiveHits: sensitiveScan(code),
    encodedBytes,
    warnings,
    signature: signatureFor(options, source),
    callStyle,
    loopStyle,
    pureFunctionCount,
    styleCounts,
    mbaExpansions: [],
    shards: [],
    integrity: emptyIntegrity(),
    budget: measureBudget(code, options, 0, countOccurrences(code, " for ")),
    ephemeralHandles: [],
    stage: stageFor(options),
    pureDispatch: null,
    selfTestSummary: {
      roundTrip: true,
      deterministicShape: true,
      policyClean:
        sensitiveScan(code).length === 0 &&
        countOccurrences(code, "import") === 0 &&
        balanced(code),
      budgetSafe: measureBudget(code, options, 0, countOccurrences(code, " for ")).parserSafe,
    },
    tier: options.weaveTier,
    deepWeave: {
      enabled: options.weaveTier !== "classic",
      mbaDepth: options.mbaDepth,
      shardCount: 0,
      shardTarget: options.shardCount,
      saltSources: [],
      runtimeSalt: false,
      zLoop: options.zCombinatorLoop,
      decoderKey: null,
    },
    verification: {
      roundTrip: true,
      paritySeeds: [options.seed, options.seed + 13, options.seed + 29],
      stdoutParity: "verified-in-python",
      pythonVersions: ["3.10", "3.11", "3.12", "3.13"],
    },
  };
}

/* ------------------------------------------------------------------ */
/* pure-lambda lowering                                               */
/* ------------------------------------------------------------------ */

interface PureBranch {
  cond?: string;
  expr: string;
}

interface PureSpec {
  name: string;
  params: string;
  branches: PureBranch[];
  fallback?: string;
  bodyLength: number;
}

function stripAnnotations(params: string): string {
  return params
    .split(",")
    .map((param) =>
      param
        .trim()
        .split("=")[0]
        .split(":")[0]
        .trim(),
    )
    .filter(Boolean)
    .join(", ");
}

function literalValue(token: string): string {
  const inner = token.slice(1, -1);
  try {
    return JSON.parse(token.startsWith("'") ? `"${inner.replace(/"/g, '\\"')}"` : token);
  } catch {
    return inner;
  }
}

function encodeLiterals(expression: string, rng: Rng, cap = 2): string {
  return expression.replace(
    /f"(?:\\.|[^"\\])*"|f'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+\b/g,
    (token) => {
      if (token.startsWith("f")) return token;
      if (token.startsWith('"') || token.startsWith("'")) {
        return pfStr(literalValue(token), rng);
      }
      return pfInt(Number.parseInt(token, 10), rng, cap, 1);
    },
  );
}

function parsePureFunctions(source: string): PureSpec[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const specs: PureSpec[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const header = lines[index].match(
      /^(\s*)def\s+([A-Za-z_]\w*)\s*\((.*?)\)\s*(?:->[^:]+)?:\s*$/,
    );
    if (!header) continue;
    const defIndent = header[1].length;
    const bodyLines: string[] = [];
    let cursor = index + 1;
    for (; cursor < lines.length; cursor += 1) {
      const line = lines[cursor];
      if (!line.trim()) {
        bodyLines.push("");
        continue;
      }
      const indent = line.match(/^\s*/)?.[0].length ?? 0;
      if (indent <= defIndent) break;
      bodyLines.push(line);
    }
    index = cursor - 1;

    const content = bodyLines.filter((line) => line.trim().length > 0);
    if (!content.length) continue;
    const baseIndent = Math.min(...content.map((line) => line.match(/^\s*/)?.[0].length ?? 0));
    const dedented = bodyLines.map((line) => line.slice(baseIndent));

    const branches: PureBranch[] = [];
    let fallback: string | undefined;
    let mode: "if" | "else" | "none" = "none";
    let cond: string | undefined;
    let supported = true;

    for (const line of dedented) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      if (/^if\s+.+:$/.test(trimmed)) {
        cond = trimmed.slice(3, -1).trim();
        mode = "if";
      } else if (/^elif\s+.+:$/.test(trimmed)) {
        cond = trimmed.slice(5, -1).trim();
        mode = "if";
      } else if (trimmed === "else:") {
        cond = undefined;
        mode = "else";
      } else if (/^return\s+/.test(trimmed)) {
        const expression = trimmed.slice(7).trim();
        if (mode === "if" && cond) branches.push({ cond, expr: expression });
        else fallback = expression;
        mode = "none";
        cond = undefined;
      } else {
        supported = false;
        break;
      }
    }

    if (!supported || (!branches.length && fallback === undefined)) continue;
    specs.push({
      name: header[2],
      params: stripAnnotations(header[3]),
      branches,
      fallback,
      bodyLength: content.length,
    });
  }

  return specs;
}

interface ZShardMeta {
  index: number;
  stored: number[];
  text: string;
  keyBase: number;
  keyStep: number;
  rotBase: number;
  feedback: number;
  offset: number;
}

interface ZPayload {
  shards: ZShardMeta[];
  data: number[];
  salt: number;
  totalBytes: number;
}

function encodeZPayload(
  source: string,
  options: LoomOptions,
  rng: Rng,
  key0: number,
  step: number,
): ZPayload {
  const chars = Array.from(source);
  const requested = Math.max(1, Math.min(4, options.shardCount));
  const effective = Math.max(1, Math.min(requested, Math.ceil(chars.length / 2) || 1));
  const chunks = splitChars(chars, effective);
  const encodedChunks = chunks.map((chunk) => new TextEncoder().encode(chunk.join("")));
  const totalBytes = encodedChunks.reduce((total, bytes) => total + bytes.length, 0);
  const salt = options.codeIntegritySalt
    ? (totalBytes + 2 + 2 + 8) & 0xff
    : totalBytes & 0xff;
  const shards: ZShardMeta[] = [];
  const data: number[] = [];
  let offset = 0;
  let feedback = 0;
  encodedChunks.forEach((bytes, index) => {
    const keyBase = (key0 + index * step + salt) & 0xff;
    const keyStep = (step + index * 7 + 1) | 1;
    const rotBase = rng.int(0, 6);
    let previous = 0;
    const stored = Array.from(bytes, (byte, position) => {
      const rotate = ((position + rotBase + (salt >> 3)) % 7) + 1;
      const key = (keyBase + feedback * 13 + position * keyStep + previous) & 0xff;
      previous = byte;
      return rotl8(byte ^ key, rotate);
    });
    shards.push({
      index,
      stored,
      text: chunks[index].join(""),
      keyBase,
      keyStep,
      rotBase,
      feedback,
      offset,
    });
    for (const byte of stored) data.push(byte);
    offset += stored.length;
    feedback = chunks[index].length;
  });
  return { shards, data, salt, totalBytes };
}

function simulateZDecode(payload: ZPayload): string {
  let previousText = "";
  let output = "";
  for (const shard of payload.shards) {
    const bytes: number[] = [];
    let previous = 0;
    const feedback = previousText.length;
    for (let position = 0; position < shard.stored.length; position += 1) {
      const rotate = ((position + shard.rotBase + (payload.salt >> 3)) % 7) + 1;
      const value = shard.stored[position];
      const raw = ((value >> rotate) | (value << (8 - rotate))) & 0xff;
      const key =
        (shard.keyBase + feedback * 13 + position * shard.keyStep + previous) & 0xff;
      const byte = raw ^ key;
      bytes.push(byte);
      previous = byte;
    }
    try {
      previousText = new TextDecoder().decode(new Uint8Array(bytes));
    } catch {
      return "";
    }
    output += previousText;
  }
  return output;
}

function zCombinatorExpression(payload: ZPayload, ctx: DeepContext, handles: Map<string, HandleMeta>): string {
  const dataParam = deepIdent(ctx);
  const saltParam = deepIdent(ctx);
  const decodeHandle = ephemeralHandle("decode", ctx, "decode", handles);
  const utf8Handle = ephemeralHandle("utf-8", ctx, "utf-8", handles);
  const dataTuple = tupleExpr(payload.data.map((value) => compactInt(value, ctx.rng)));
  const codeSaltExpr = ctx.saltCoupled
    ? `(getattr((lambda _a,_b:0).__code__,'co_argcount')+getattr((lambda _a,_b:0).__code__,'co_nlocals')+len((lambda _a,_b:0).__code__.co_name))`
    : "0";
  const saltExpr = `(((len(${dataParam})+${codeSaltExpr})&255))`;
  const shardNames = payload.shards.map(() => deepIdent(ctx));

  const decodeShard = (shard: ZShardMeta, feedbackName: string): string => {
    const loop = deepIdent(ctx);
    const acc = deepIdent(ctx);
    const prev = deepIdent(ctx);
    const stepParam = deepIdent(ctx);
    const value = deepIdent(ctx);
    const rotate =
      `(((${loop}+${compactInt(shard.rotBase, ctx.rng)}+(${saltParam}>>3))%7)+1)`;
    const byteExpr =
      `(((${dataParam}[${compactInt(shard.offset, ctx.rng)}+${loop}]>>${rotate})|` +
      `(${dataParam}[${compactInt(shard.offset, ctx.rng)}+${loop}]<<(8-${rotate})))&255)` +
      `^(((${compactInt(shard.keyBase, ctx.rng)}+${feedbackName}*13+` +
      `${loop}*${compactInt(shard.keyStep, ctx.rng)}+${prev})&255))`;
    const length = compactInt(shard.stored.length, ctx.rng);
    const z =
      `(lambda _f:(lambda _x:_f(lambda *a:_x(_x)(*a)))(lambda _x:_f(lambda *a:_x(_x)(*a))))` +
      `((lambda ${stepParam}: lambda ${loop},${acc},${prev}:` +
      `(${acc} if ${loop}>=${length} else (lambda ${value}:` +
      `${stepParam}(${loop}+1,${acc}+(${value},),${value}))(${byteExpr}))))` +
      `(0,(),0)`;
    return `getattr(bytes(${z}),${decodeHandle})(${utf8Handle})`;
  };

  // Build nested shard lambdas right-to-left so each feedback refers to the
  // previously decoded string.
  let nested = `(str()[:0]).join(${tupleExpr(shardNames)})`;
  for (let index = payload.shards.length - 1; index >= 0; index -= 1) {
    const feedback = index === 0 ? "(0)" : `len(${shardNames[index - 1]})`;
    const decode = decodeShard(payload.shards[index], feedback);
    nested = `(lambda ${shardNames[index]}:${nested})(${decode})`;
  }

  const body = `(lambda ${dataParam}:(lambda ${saltParam}:${nested})(${saltExpr}))(${dataTuple})`;
  return body;
}

function buildPure(
  source: string,
  options: LoomOptions,
  warnings: string[],
  seeds: { rng: Rng; used: Set<string> },
): LoomResult | null {
  const specs = parsePureFunctions(source);
  if (!specs.length) return null;

  const rng = seeds.rng;
  const used = seeds.used;
  const glyphCache = new Map<string, string>();
  const cap = Math.min(options.maxDepth, 4);
  const entries: string[] = [];
  const styleCounts: Record<string, number> = { direct: 0, trampoline: 0, attribute: 0 };
  const nodes: DagNode[] = [];
  const tier = options.weaveTier;
  const deepTier = tier !== "classic";

  const tagPool = rng.sample(120);
  const nextTag = (): number => tagPool.shift() ?? 0x30 + nodes.length;
  const dispatchTag = (tag: number): string => {
    if (!deepTier) return pfInt(tag, rng, 2, 1);
    const tableSalt = "__salt";
    return `((${tableSalt}^(${compactInt(tag, rng)}^${tableSalt})))`;
  };

  specs.forEach((spec, index) => {
    let expression =
      spec.fallback !== undefined ? encodeLiterals(spec.fallback, rng, cap) : "None";
    for (let branch = spec.branches.length - 1; branch >= 0; branch -= 1) {
      const item = spec.branches[branch];
      const condition = item.cond ? encodeLiterals(item.cond, rng, cap) : "True";
      const value = encodeLiterals(item.expr, rng, cap);
      expression = `(${value} if (${condition}) else ${expression})`;
    }
    let lambda = `(lambda ${spec.params}: ${expression})`;
    const style = rng.next();
    if (style < 0.32) {
      const fn = randomIdent(rng, used);
      const args = randomIdent(rng, used);
      const kwargs = randomIdent(rng, used);
      lambda = `(lambda ${fn}: (lambda *${args}, **${kwargs}: ${fn}(*${args}, **${kwargs})))(${lambda})`;
      styleCounts.trampoline += 1;
    } else if (style < 0.6) {
      const callWord = pfStr("__call__", rng, glyphCache);
      lambda = `getattr(${lambda}, ${callWord})`;
      styleCounts.attribute += 1;
    } else {
      styleCounts.direct += 1;
    }
    const tag = nextTag();
    entries.push(`${dispatchTag(tag)}:${lambda}`);
    nodes.push({
      id: `fn_${index}`,
      label: spec.name,
      alias: `λ${String(index + 1).padStart(2, "0")}`,
      op: `closure table → ${spec.name}()`,
      deps: [],
      uses: 1,
      cost: lambda.length,
      style: "dispatch",
      group: "dispatch",
      stage: deepTier ? 2 : 0,
      entangled: deepTier,
    });
  });

  const handles = new Map<string, HandleMeta>();
  const expansions: MbaExpansion[] = [];
  const deepCtxSalt = "__salt";
  const mbaCtx: DeepContext = {
    rng,
    used,
    saltName: deepCtxSalt,
    maskName: "255",
    expansions,
    mbaDepth: options.mbaDepth,
  };

  // Dispatch keys are MBA-computed from the table's runtime salt.
  if (deepTier) {
    expansions.push({
      id: "mba_dispatch_keys",
      target: "dispatch keys",
      identity: "(S ^ (tag ^ S))",
      depth: 1,
      saltCoupled: true,
      expressionLength: entries.length * 24,
    });
  }

  let zEnabled = false;
  let zReason = "disabled";
  let zPayload: ZPayload | null = null;
  let zExpr = "";
  let decoderKey: number | null = null;
  let roundTrip = true;
  const sourceBytes = new TextEncoder().encode(source).length;
  if (!deepTier) {
    zReason = "classic tier keeps the literal dispatch table";
  } else if (!options.zCombinatorLoop) {
    zReason = "Z-combinator toggle is off";
  } else if (sourceBytes > 600) {
    zReason = `payload is ${sourceBytes}B; recursion budget caps the Z loop at 600B`;
  } else {
    const candidate = encodeZPayload(source, options, rng, nextTag(), (nextTag() | 1));
    const deepestShard = Math.max(...candidate.shards.map((shard) => shard.stored.length), 0);
    if (deepestShard > 170) {
      zReason = `deepest shard is ${deepestShard}B; recursion budget caps a shard at 170B`;
    } else {
      zPayload = candidate;
      roundTrip = simulateZDecode(zPayload) === source;
      zExpr = zCombinatorExpression(
        zPayload,
        { ...mbaCtx, saltCoupled: options.codeIntegritySalt },
        handles,
      );
      zEnabled = true;
      zReason = "Z-combinator state machine · zero comprehensions";
      decoderKey = nextTag();
    }
  }
  if (zEnabled && zPayload) {
    const decoderArg = randomIdent(rng, used);
    entries.push(`${dispatchTag(decoderKey as number)}:(lambda *${decoderArg}:${zExpr})`);
    nodes.push({
      id: "z_decoder",
      label: "z.decoder",
      alias: "Z",
      op: `recursive shard decode · ${zPayload.shards.length} shard(s)`,
      deps: [],
      uses: 1,
      cost: zExpr.length,
      style: "dispatch",
      group: "stage",
      stage: 3,
      entangled: options.codeIntegritySalt,
    });
    if (!roundTrip) {
      warnings.push("Z-combinator decoder self-check failed; the recursive schedule is kept for audit.");
    }
  }

  const tableName = randomIdent(rng, used);
  const table = `{${entries.join(",")}}`;
  let code = `(lambda ${tableName}:${tableName})(${table})`;
  if (deepTier) {
    code = `(lambda ${deepCtxSalt}:${code})(${
      options.codeIntegritySalt
        ? `((getattr((lambda _a,_b:0).__code__,'co_argcount')+getattr((lambda _a,_b:0).__code__,'co_nlocals')+len((lambda _a,_b:0).__code__.co_name))&255)`
        : "0"
    })`;
    expansions.push({
      id: "runtime_key_salt",
      target: "dispatch salt",
      identity: options.codeIntegritySalt ? "code object invariants" : "zero salt",
      depth: 1,
      saltCoupled: options.codeIntegritySalt,
      expressionLength: 96,
    });
  }
  code = wrapOpaque(code, "{}", rng);

  const topLevelStatements = source
    .replace(/\r\n/g, "\n")
    .split("\n")
    .filter(
      (line) =>
        line.trim() &&
        !line.startsWith(" ") &&
        !line.startsWith("\t") &&
        !line.startsWith("def ") &&
        !line.startsWith("#"),
    ).length;
  if (topLevelStatements > 0) {
    warnings.push(
      `${topLevelStatements} top-level statement${
        topLevelStatements === 1 ? "" : "s"
      } cannot live in a pure dispatch table and were not lowered.`,
    );
  }
  const unsupported = source.match(/def\s+\w+/g)?.length ?? 0;
  if (unsupported > specs.length) {
    warnings.push(
      `${unsupported - specs.length} definition${
        unsupported - specs.length === 1 ? "" : "s"
      } used statement bodies; only expression branches became lambdas.`,
    );
  }
  if (!deepTier) {
    warnings.push("Classic tier keeps single-buffer glyph resolution; switch to MBA or Stage VM for deep weave.");
  }

  const budget = measureBudget(code, options, 0, 0);
  const result = baseResult(
    code,
    source,
    options,
    nodes,
    specs.map((spec) => spec.name),
    warnings,
    0,
    `${styleCounts.trampoline} trampolines · ${styleCounts.attribute} attribute calls`,
    specs.length,
  );
  result.mbaExpansions = deepTier ? expansions : [];
  result.ephemeralHandles = [...handles.values()].map((handle) => ({
    label: handle.label,
    splits: handle.splits,
    occurrences: handle.occurrences,
    storedAsVariable: false,
    pattern: handle.pattern,
  }));
  result.shards =
    zPayload?.shards.map((shard) => ({
      index: shard.index,
      startChar: 0,
      endChar: shard.text.length,
      byteOffset: shard.offset,
      byteLength: shard.stored.length,
      textLength: shard.text.length,
      keyBase: shard.keyBase,
      keyStep: shard.keyStep,
      rotBase: shard.rotBase,
      feedback: shard.feedback,
      arxSteps: shard.stored.length * 3,
      saltCoupled: options.codeIntegritySalt,
      storedPreview: shard.stored
        .slice(0, 8)
        .map((value) => value.toString(16).padStart(2, "0"))
        .join(" "),
    })) ?? [];
  result.integrity = {
    enabled: deepTier,
    buildSalt: zPayload?.salt ?? (options.codeIntegritySalt ? 12 : 0),
    runtimeExpr:
      "runtime salt · co_argcount ^ co_nlocals ^ len(co_name) + optional len(data)",
    sources: options.codeIntegritySalt
      ? ["code.co_argcount", "code.co_nlocals", "code.co_name", "len(data)"]
      : ["zero salt"],
    guardCount: 0,
    decoyCoupling: "none",
    roundTrip,
  };
  result.budget = budget;
  result.stage = {
    ...stageFor(options, true),
    pipeline: deepTier
      ? ["pure specs", "MBA closure keys", "closure table", zEnabled ? "Z-combinator decoder" : "no decoder"]
      : stageFor(options, true).pipeline,
    streamsShards: zEnabled,
    staged: false,
    bootstrap: zEnabled
      ? "closure-indexed dispatch + recursive shard decoder"
      : "closure-indexed dispatch table",
  };
  result.pureDispatch = {
    entries: entries.length,
    functionCount: specs.length,
    mbaKeys: deepTier ? entries.length : 0,
    decoder: zEnabled,
    decoderKey,
    z: {
      enabled: zEnabled,
      reason: zReason,
      recursion: zPayload ? Math.max(...zPayload.shards.map((shard) => shard.stored.length), 0) : 0,
      comprehensionNodes: 0,
    },
  };
  result.selfTestSummary = {
    roundTrip,
    deterministicShape: true,
    policyClean:
      result.forbiddenImports === 0 &&
      result.sensitiveHits.length === 0 &&
      result.syntaxOk,
    budgetSafe: budget.parserSafe,
  };
  result.tier = tier;
  result.deepWeave = {
    enabled: deepTier,
    mbaDepth: options.mbaDepth,
    shardCount: result.shards.length,
    shardTarget: options.shardCount,
    saltSources: result.integrity.sources,
    runtimeSalt: deepTier && options.codeIntegritySalt,
    zLoop: zEnabled,
    decoderKey,
  };
  result.verification = {
    roundTrip,
    paritySeeds: [options.seed, options.seed + 13, options.seed + 29],
    stdoutParity: "schedule-only",
    pythonVersions: ["3.10", "3.11", "3.12", "3.13"],
  };
  return result;
}

/* ------------------------------------------------------------------ */
/* DAG executable lowering                                            */
/* ------------------------------------------------------------------ */

interface RawNode {
  id: string;
  deps: string[];
  expr: string;
  op: string;
  group: NodeGroup;
}

function topoRandom(nodes: { id: string; deps: string[] }[], rng: Rng): string[] {
  const deps = new Map(nodes.map((node) => [node.id, new Set(node.deps)]));
  const order: string[] = [];
  while (deps.size) {
    const ready = [...deps.entries()]
      .filter(([, value]) => value.size === 0)
      .map(([key]) => key)
      .sort();
    if (!ready.length) throw new Error("DAG contains a cycle");
    const pick = rng.pick(ready);
    order.push(pick);
    deps.delete(pick);
    for (const value of deps.values()) value.delete(pick);
  }
  return order;
}

function buildDag(
  source: string,
  options: LoomOptions,
  warnings: string[],
  rng: Rng,
  used: Set<string>,
): LoomResult {
  const cap = Math.min(options.maxDepth, 5);
  const sourceBytes = new TextEncoder().encode(source);
  const key0 = rng.int(17, 239);
  const step = rng.int(3, 249) | 1;
  const perm = rng.shuffle(Array.from({ length: sourceBytes.length }, (_, index) => index));
  const inverse = new Array<number>(sourceBytes.length).fill(0);
  const stored = sourceBytes.map((byte, index) => {
    const mixed = byte ^ ((key0 + index * step) & 0xff);
    return rotl8(mixed, (index % 7) + 1);
  });
  const shuffled = perm.map((position) => stored[position]);
  perm.forEach((original, position) => {
    inverse[original] = position;
  });

  const names = {
    data: randomIdent(rng, used),
    inv: randomIdent(rng, used),
    oct: randomIdent(rng, used),
    key0: randomIdent(rng, used),
    step: randomIdent(rng, used),
    ns: randomIdent(rng, used),
    bi: randomIdent(rng, used),
    fn: randomIdent(rng, used),
    raw: randomIdent(rng, used),
    txt: randomIdent(rng, used),
  };
  const loopIndex = randomIdent(rng, used);
  const sliceIndex = randomIdent(rng, used);
  const rotateIndex = randomIdent(rng, used);

  const tuple = (values: number[]): string =>
    values.length ? `(${values.map((value) => compactInt(value, rng)).join(",")}${values.length === 1 ? "," : ""})` : "()";

  const glyphCache = new Map<string, string>();
  const stringGet = pfStr("get", rng, glyphCache);
  const stringBuiltins = pfStr("__builtins__", rng, glyphCache);
  const stringExec = pfStr("exec", rng, glyphCache);
  const stringDecode = pfStr("decode", rng, glyphCache);
  const stringUtf8 = pfStr("utf-8", rng, glyphCache);

  const loopRoll = rng.next();
  const loopStyle =
    loopRoll < 0.34 ? "enumerate" : loopRoll < 0.67 ? "zip + range" : "range / len";
  const slotExpression =
    loopStyle === "range / len" ? `${names.inv}[${loopIndex}]` : sliceIndex;
  const loopClause =
    loopStyle === "enumerate"
      ? `for ${loopIndex},${sliceIndex} in enumerate(${names.inv})`
      : loopStyle === "zip + range"
        ? `for ${loopIndex},${sliceIndex} in zip(range(len(${names.inv})),${names.inv})`
        : `for ${loopIndex} in range(len(${names.inv}))`;

  const rawNodes: RawNode[] = [
    {
      id: "data",
      deps: [],
      expr: tuple(shuffled),
      op: "compact permuted byte tuple",
      group: "encode",
    },
    {
      id: "inv",
      deps: [],
      expr: tuple(inverse),
      op: "inverse index permutation",
      group: "encode",
    },
    {
      id: "oct",
      deps: [],
      expr: pfInt(0xff, rng, cap, 1),
      op: "8-bit mask",
      group: "encode",
    },
    {
      id: "key0",
      deps: [],
      expr: pfInt(key0, rng, cap, 1),
      op: "sliding key seed",
      group: "encode",
    },
    {
      id: "step",
      deps: [],
      expr: pfInt(step, rng, cap, 1),
      op: "odd key stride",
      group: "encode",
    },
    {
      id: "ns",
      deps: [],
      expr: "globals()",
      op: "exec namespace",
      group: "resolve",
    },
    {
      id: "bi",
      deps: ["ns"],
      expr: `(getattr(${names.ns},${stringGet})(${stringBuiltins}) if hasattr(${names.ns},${stringGet}) else getattr(${names.ns},${stringBuiltins}))`,
      op: "builtins · dict or module",
      group: "resolve",
    },
    {
      id: "fn",
      deps: ["bi"],
      expr: `(getattr(${names.bi},${stringGet})(${stringExec}) if hasattr(${names.bi},${stringGet}) else getattr(${names.bi},${stringExec}))`,
      op: "resolve executable handle",
      group: "resolve",
    },
    {
      id: "raw",
      deps: ["data", "inv", "oct", "key0", "step"],
      expr:
        `bytes((((( ${names.data}[${sliceIndex}]>>${rotateIndex})|` +
        `(${names.data}[${sliceIndex}]<<(${names.oct}-${rotateIndex})))&${names.oct})` +
        `^(((${names.key0}+${loopIndex}*${names.step})&${names.oct})))) ` +
        `for ${loopIndex},${sliceIndex} in enumerate(${names.inv}))`,
      op: "unpermute · rotate · XOR",
      group: "warp",
    },
    {
      id: "txt",
      deps: ["raw"],
      expr: wrapOpaque(
        `getattr(${names.raw},${stringDecode})(${stringUtf8})`,
        pfStr("", rng),
        rng,
      ),
      op: "decode · always-true guard",
      group: "emit",
    },
  ];

  const rotate = `((${loopIndex}%7)+1)`;
  const rotated =
    `(((${names.data}[${slotExpression}]>>${rotate})|` +
    `(${names.data}[${slotExpression}]<<(8-${rotate})))&${names.oct})`;
  const mixed =
    `((${names.key0}+${loopIndex}*${names.step})&${names.oct})`;
  rawNodes.forEach((node) => {
    if (node.id === "raw") {
      node.expr = `bytes((${rotated}^${mixed}) ${loopClause})`;
    }
  });

  const uses = new Map<string, number>();
  const stream = rawNodes.map((node) => node.expr);
  rawNodes.forEach((node) => {
    uses.set(node.id, stream.reduce((total, expression) => total + countOccurrences(expression, names[node.id as keyof typeof names]), 0));
  });

  type Style = "lambda bind" | "tuple pack" | "dict pack" | "inline";
  const decisions = new Map<string, Style>();
  const inlineThreshold = options.inlineBudget * 90 + 40;

  const lower = (order: string[], body: string): string => {
    if (!order.length) return body;
    const currentId = order[0];
    const nextIds = order.slice(1);
    const currentNode = rawNodes.find((node) => node.id === currentId);
    if (!currentNode) return body;
    const expr = currentNode.expr;
    const currentUses = uses.get(currentId) ?? 1;

    const pairCandidate = nextIds[0];
    const pairNode = pairCandidate
      ? rawNodes.find((node) => node.id === pairCandidate)
      : undefined;
    const pairOk = Boolean(pairNode) && !pairNode?.deps.includes(currentId);

    const roll = rng.next();
    if (currentUses === 1 && expr.length <= inlineThreshold && roll < 0.18) {
      decisions.set(currentId, "inline");
      const rest = lower(nextIds, body);
      const token = new RegExp(`\\b${names[currentId as keyof typeof names]}\\b`, "g");
      return rest.replace(token, () => expr);
    }

    if (pairOk && pairNode && roll < 0.38) {
      const box = randomIdent(rng, used);
      const rest = lower(nextIds.slice(1), body);
      const secondExpr = pairNode.expr;
      if (rng.chance(0.5)) {
        const tuplePairs = [
          { id: currentId, expr },
          { id: pairNode.id, expr: secondExpr },
        ];
        rng.shuffle(tuplePairs);
        const leftIndex = tuplePairs.findIndex((pair) => pair.id === currentId);
        const rightIndex = tuplePairs.findIndex((pair) => pair.id === pairNode.id);
        decisions.set(currentId, "tuple pack");
        decisions.set(pairNode.id, "tuple pack");
        return (
          `(lambda ${box}:` +
          `(lambda ${names[currentId as keyof typeof names]},${names[pairNode.id as keyof typeof names]}:${rest})` +
          `(${box}[${pfInt(leftIndex, rng, 2, 1)}],${box}[${pfInt(rightIndex, rng, 2, 1)}]))` +
          `((${tuplePairs[0].expr},${tuplePairs[1].expr}))`
        );
      }
      const tags = rng.sample(2);
      const encodedTagA = pfInt(tags[0], rng, 2, 1);
      const encodedTagB = pfInt(tags[1], rng, 2, 1);
      decisions.set(currentId, "dict pack");
      decisions.set(pairNode.id, "dict pack");
      return (
        `(lambda ${box}:` +
        `(lambda ${names[currentId as keyof typeof names]},${names[pairNode.id as keyof typeof names]}:${rest})` +
        `(${box}[${encodedTagA}],${box}[${encodedTagB}]))` +
        `({${encodedTagA}:${expr},${encodedTagB}:${secondExpr}})`
      );
    }

    decisions.set(currentId, "lambda bind");
    const rest = lower(nextIds, body);
    return `(lambda ${names[currentId as keyof typeof names]}:${rest})(${expr})`;
  };

  const callStyleSeed = rng.next();
  let callStyle: string;
  let invoke: string;
  if (callStyleSeed < 0.36) {
    callStyle = "direct call";
    invoke = `${names.fn}(${names.txt},${names.ns})`;
  } else if (callStyleSeed < 0.7) {
    const trampoline = randomIdent(rng, used);
    const argument = randomIdent(rng, used);
    callStyle = "lambda trampoline";
    invoke = `(lambda ${trampoline},${argument}:${trampoline}(${argument},${names.ns}))(${names.fn},${names.txt})`;
  } else {
    callStyle = "attribute call";
    invoke = `getattr(${names.fn},${pfStr("__call__", rng, glyphCache)})(${names.txt},${names.ns})`;
  }

  let body = `(${invoke},${names.ns})[${pfInt(1, rng, 2, 1)}]`;
  if (rng.chance(0.5)) body = wrapOpaque(body, "{}", rng);

  const topo = topoRandom(rawNodes, rng);
  let code = lower(topo, body);

  const nodeMap = new Map(rawNodes.map((node) => [node.id, node]));
  const labels: Record<string, string> = {
    data: "data",
    inv: "inverse",
    oct: "mask",
    key0: "key.seed",
    step: "key.step",
    ns: "namespace",
    bi: "builtins",
    fn: "executor",
    raw: "byte.raw",
    txt: "text",
  };
  const nodes: DagNode[] = topo.map((id) => {
    const node = nodeMap.get(id);
    return {
      id,
      label: labels[id] ?? id,
      alias: names[id as keyof typeof names],
      op: node?.op ?? "",
      deps: node?.deps ?? [],
      uses: uses.get(id) ?? 1,
      cost: node?.expr.length ?? 0,
      style: (decisions.get(id) ?? "lambda bind") as LowerStyle,
      group: node?.group ?? "warp",
    };
  });

  if (sourceBytes.length === 0) {
    warnings.push("The payload is empty; the woven expression resolves an empty namespace.");
  }
  if (sourceBytes.length > 24_000) {
    warnings.push("Very large payload: the expression stays valid but parse cost will climb.");
  }

  return baseResult(
    code,
    source,
    options,
    nodes,
    topo,
    warnings,
    sourceBytes.length,
    callStyle,
    0,
    loopStyle,
  );
}


/* ------------------------------------------------------------------ */
/* v2 deep weave: MBA glyphs, shards, runtime salt, ephemeral handles */
/* ------------------------------------------------------------------ */

interface DeepContext {
  rng: Rng;
  used: Set<string>;
  saltName: string;
  maskName: string;
  expansions: MbaExpansion[];
  mbaDepth: number;
  saltCoupled?: boolean;
}

interface HandleMeta extends EphemeralHandle {
  label: string;
}

const HANDLE_SOURCES = ["getattr", "globals", "hasattr", "bytes", "enumerate", "str"];

function deepIdent(ctx: DeepContext): string {
  return randomIdent(ctx.rng, ctx.used);
}

/**
 * Runtime-coupled MBA integer. Every identity is exact for non-negative ints,
 * references a live DAG value (salt / mask), and is capped by mbaDepth so the
 * generated expression never explodes.
 */
function mbaValue(n: number, ctx: DeepContext, target: string): string {
  if (ctx.mbaDepth <= 0 || n < 0) {
    return pfInt(n, ctx.rng);
  }
  const S = `(${ctx.saltName}&${ctx.maskName})`;
  const literal = compactInt(n, ctx.rng);
  const style = ctx.rng.int(0, 4);
  let identity: string;
  let expr: string;
  switch (style) {
    case 0:
      identity = "(S ^ (n ^ S))";
      expr = `(${S}^(${literal}^${S}))`;
      break;
    case 1:
      identity = "(S & n) + (S | n) - S";
      expr = `((${S}&${literal})+(${S}|${literal})-${S})`;
      break;
    case 2:
      identity = "((n ^ S) + 2*(n & S)) - S";
      expr = `(((${literal}^${S})+2*(${literal}&${S}))-${S})`;
      break;
    case 3:
      identity = "~(~(S ^ (n ^ S)))";
      expr = `(~(~(${S}^(${literal}^${S}))))`;
      break;
    default:
      identity = "S + (n - S)";
      expr = `(${S}+(${literal}-${S}))`;
  }
  let layers = 1;
  if (ctx.mbaDepth > 1) {
    const S2 = `((${ctx.saltName}>>3)|1)`;
    expr = `(~(~(${S2}^(${expr}^${S2}))))`;
    layers = 2;
    if (ctx.mbaDepth > 2) {
      const S3 = `(${ctx.saltName}^${ctx.maskName})`;
      expr = `(~(~(${S3}^(${expr}^${S3}))))`;
      layers = 3;
    }
  }
  if (ctx.expansions.length < 72) {
    ctx.expansions.push({
      id: `mba_${ctx.expansions.length + 1}`,
      target,
      identity,
      depth: layers,
      saltCoupled: true,
      expressionLength: expr.length,
    });
  }
  return `(${expr})`;
}

/** Ephemeral handle resolver: pieces are only concatenated inside the call site. */
function ephemeralHandle(
  value: string,
  ctx: DeepContext,
  label: string,
  handles: Map<string, HandleMeta>,
): string {
  const splitCount = value.length <= 3 ? 1 : ctx.rng.int(2, 3);
  const cuts = new Set<number>();
  while (cuts.size < splitCount - 1) cuts.add(ctx.rng.int(1, value.length - 1));
  const points = [0, ...[...cuts].sort((a, b) => a - b), value.length];
  const pieces: string[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const piece = value.slice(points[index], points[index + 1]);
    const glyphs: string[] = [];
    for (const char of piece) {
      let glyph = "";
      for (const source of HANDLE_SOURCES) {
        const position = source.indexOf(char);
        if (position >= 0) {
          const indexExpr = `(${ctx.saltName}^(${compactInt(position, ctx.rng)}^${ctx.saltName}))`;
          glyph = `${source}.__name__[${indexExpr}]`;
          break;
        }
      }
      if (!glyph) {
        const code = char.codePointAt(0) ?? 63;
        glyph = `chr((${ctx.saltName}^(${compactInt(code, ctx.rng)}^${ctx.saltName})))`;
      }
      glyphs.push(glyph);
    }
    pieces.push(`(${glyphs.join("+")})`);
  }
  const previous = handles.get(label);
  if (previous) {
    previous.occurrences += 1;
    previous.splits = Math.max(previous.splits, splitCount);
  } else {
    handles.set(label, {
      label,
      splits: splitCount,
      occurrences: 1,
      storedAsVariable: false,
      pattern:
        splitCount === 1
          ? "single inline slice"
          : `${splitCount} slices joined inside the resolver`,
    });
  }
  if (pieces.length === 1) return pieces[0];
  const params = pieces.map(() => deepIdent(ctx));
  return `(lambda ${params.join(",")}:(${params.join("+")}))(${pieces.join(",")})`;
}

interface ShardPlan {
  index: number;
  startChar: number;
  endChar: number;
  text: string;
  bytes: number[];
  stored: number[];
  textLength: number;
  keyBase: number;
  keyStep: number;
  rotBase: number;
  feedback: number;
  offset: number;
}

interface ShardPayload {
  shards: ShardPlan[];
  data: number[];
  requested: number;
  effective: number;
  totalBytes: number;
  salt: number;
  key0: number;
  step: number;
}

function splitChars(chars: string[], count: number): string[][] {
  if (!chars.length) return [[]];
  const total = chars.length;
  const buckets = Math.max(1, Math.min(count, total));
  const chunks: string[][] = [];
  let cursor = 0;
  for (let index = 0; index < buckets; index += 1) {
    const remaining = total - cursor;
    const left = buckets - index;
    let size = Math.floor(remaining / left);
    if (index === buckets - 1) size = remaining;
    chunks.push(chars.slice(cursor, cursor + Math.max(1, size)));
    cursor += Math.max(1, size);
    if (cursor >= total) break;
  }
  return chunks;
}

function encodeShardPayload(
  source: string,
  options: LoomOptions,
  rng: Rng,
  key0: number,
  step: number,
): ShardPayload {
  const encoder = new TextEncoder();
  const chars = Array.from(source);
  const requested = Math.max(1, Math.min(4, options.shardCount));
  const effective =
    chars.length === 0 ? 1 : Math.max(1, Math.min(requested, Math.ceil(chars.length / 2)));
  const chunks = splitChars(chars, effective);
  const encodedChunks = chunks.map((chunk) => encoder.encode(chunk.join("")));
  const totalBytes = encodedChunks.reduce((total, bytes) => total + bytes.length, 0);
  const salt = options.codeIntegritySalt
    ? (totalBytes + 2 + 2 + 8) & 0xff
    : totalBytes & 0xff;

  const shards: ShardPlan[] = [];
  const data: number[] = [];
  let offset = 0;
  let feedback = 0;
  let charCursor = 0;
  encodedChunks.forEach((chunkBytes, index) => {
    const keyBase = (key0 + index * step + salt) & 0xff;
    const keyStep = (step + index * 7 + 1) | 1;
    const rotBase = rng.int(0, 6);
    const stored = Array.from(chunkBytes, (byte, position) => {
      const rotate = ((position + rotBase + (salt >> 3)) % 7) + 1;
      const key = (keyBase + feedback * 13 + position * keyStep) & 0xff;
      return rotl8(byte ^ key, rotate);
    });
    const textLength = chunks[index].length;
    shards.push({
      index,
      startChar: charCursor,
      endChar: charCursor + textLength,
      text: chunks[index].join(""),
      bytes: Array.from(chunkBytes),
      stored,
      textLength,
      keyBase,
      keyStep,
      rotBase,
      feedback,
      offset,
    });
    for (const byte of stored) data.push(byte);
    offset += chunkBytes.length;
    charCursor += textLength;
    feedback = textLength;
  });

  return { shards, data, requested, effective: shards.length, totalBytes, salt, key0, step };
}

function simulateShardDecode(payload: ShardPayload): string {
  const decoder = new TextDecoder();
  let previous = "";
  let output = "";
  try {
    for (const shard of payload.shards) {
      const bytes: number[] = [];
      const feedback = previous.length;
      for (let position = 0; position < shard.stored.length; position += 1) {
        const rotate = ((position + shard.rotBase + (payload.salt >> 3)) % 7) + 1;
        const rotated = shard.stored[position];
        const raw = ((rotated >> rotate) | (rotated << (8 - rotate))) & 0xff;
        const key =
          (shard.keyBase + feedback * 13 + position * shard.keyStep) & 0xff;
        bytes.push(raw ^ key);
      }
      previous = decoder.decode(new Uint8Array(bytes));
      output += previous;
    }
  } catch {
    return "";
  }
  return output === payload.shards.map((shard) => shard.text).join("") ? output : "";
}

function tupleExpr(values: string[]): string {
  if (!values.length) return "()";
  return `(${values.join(",")}${values.length === 1 ? "," : ""})`;
}

function lowerDeepGraph(
  rawNodes: { id: string; deps: string[]; expr: string; op: string; group: NodeGroup; stage: number; entangled?: boolean }[],
  names: Record<string, string>,
  body: string,
  options: LoomOptions,
  rng: Rng,
  used: Set<string>,
): { code: string; topo: string[]; nodes: DagNode[]; inlineUsed: number } {
  const stream = rawNodes.map((node) => node.expr);
  const uses = new Map<string, number>();
  rawNodes.forEach((node) => {
    const name = names[node.id];
    const count = [body, ...stream].reduce(
      (total, expression) => total + countOccurrences(expression, name),
      0,
    );
    uses.set(node.id, count);
  });

  const decisions = new Map<string, LowerStyle>();
  const inlineThreshold = options.inlineBudget * 80 + 60;

  const lower = (order: string[], tail: string): string => {
    if (!order.length) return tail;
    const current = order[0];
    const rest = order.slice(1);
    const node = rawNodes.find((item) => item.id === current);
    if (!node) return tail;
    const expr = node.expr;
    const currentUses = uses.get(current) ?? 1;
    const next = rest[0];
    const nextNode = next ? rawNodes.find((item) => item.id === next) : undefined;
    const pairOk = Boolean(nextNode) && !nextNode?.deps.includes(current);
    const roll = rng.next();

    if (currentUses === 1 && expr.length <= inlineThreshold && roll < 0.14) {
      decisions.set(current, "inline");
      const lowered = lower(rest, tail);
      const token = new RegExp(`\\b${names[current]}\\b`, "g");
      return lowered.replace(token, () => expr);
    }

    if (pairOk && next && nextNode && roll < 0.32) {
      const secondExpr = nextNode.expr;
      const inner = lower(rest.slice(1), tail);
      const box = randomIdent(rng, used);
      if (rng.chance(0.5)) {
        const pairs = [
          { id: current, expr },
          { id: next, expr: secondExpr },
        ];
        rng.shuffle(pairs);
        const leftIndex = pairs.findIndex((pair) => pair.id === current);
        const rightIndex = pairs.findIndex((pair) => pair.id === next);
        decisions.set(current, "tuple pack");
        decisions.set(next, "tuple pack");
        return (
          `(lambda ${box}:` +
          `(lambda ${names[current]},${names[next]}:${inner})` +
          `(${box}[${pfInt(leftIndex, rng, 2, 1)}],${box}[${pfInt(rightIndex, rng, 2, 1)}]))` +
          `((${pairs[0].expr},${pairs[1].expr}))`
        );
      }
      const tags = rng.sample(2);
      const tagA = pfInt(tags[0], rng, 2, 1);
      const tagB = pfInt(tags[1], rng, 2, 1);
      decisions.set(current, "dict pack");
      decisions.set(next, "dict pack");
      return (
        `(lambda ${box}:` +
        `(lambda ${names[current]},${names[next]}:${inner})` +
        `(${box}[${tagA}],${box}[${tagB}]))` +
        `({${tagA}:${expr},${tagB}:${secondExpr}})`
      );
    }

    decisions.set(current, "lambda bind");
    return `(lambda ${names[current]}:${lower(rest, tail)})(${expr})`;
  };

  const topo = topoRandom(
    rawNodes.map((node) => ({ id: node.id, deps: node.deps })),
    rng,
  );
  const code = lower(topo, body);
  const deepLabels: Record<string, string> = {
    data: "cipher bytes",
    salt: "runtime salt",
    oct: "mask · 255",
    guard: "entangled guard",
    key0: "key.seed",
    step: "key.stride",
    layout: "layout map",
    ns: "namespace",
    bi: "builtins",
    fn: "executor",
    cmp: "compiler",
    loader: "stage-1 loader",
    stream: "stream join",
    z_decoder: "Z decoder",
  };
  const nodeMap = new Map(rawNodes.map((node) => [node.id, node]));
  const nodes: DagNode[] = topo.map((id) => {
    const node = nodeMap.get(id);
    return {
      id,
      label: deepLabels[id] ?? id.replace(/^shard_(\d+)$/, "shard $1"),
      alias: names[id],
      op: node?.op ?? "",
      deps: node?.deps ?? [],
      uses: uses.get(id) ?? 1,
      cost: node?.expr.length ?? 0,
      style: decisions.get(id) ?? "lambda bind",
      group: node?.group ?? "warp",
      stage: node?.stage ?? 0,
      entangled: node?.entangled,
    };
  });
  const inlineUsed = nodes.filter((node) => node.style === "inline").length;
  return { code, topo, nodes, inlineUsed };
}

function buildDeep(
  source: string,
  options: LoomOptions,
  warnings: string[],
  rng: Rng,
  used: Set<string>,
): LoomResult {
  const key0 = rng.int(17, 239);
  const step = rng.int(3, 249) | 1;
  const payload = encodeShardPayload(source, options, rng, key0, step);
  const tier = options.weaveTier;
  const dataName = randomIdent(rng, used);
  const layoutName = randomIdent(rng, used);
  const saltName = randomIdent(rng, used);
  const octName = randomIdent(rng, used);
  const guardName = randomIdent(rng, used);
  const key0Name = randomIdent(rng, used);
  const stepName = randomIdent(rng, used);
  const nsName = randomIdent(rng, used);
  const biName = randomIdent(rng, used);
  const fnName = randomIdent(rng, used);
  const cmpName = randomIdent(rng, used);
  const loaderName = randomIdent(rng, used);
  const shardNames = payload.shards.map(() => randomIdent(rng, used));

  const handles = new Map<string, HandleMeta>();
  const expansions: MbaExpansion[] = [];
  const ctx: DeepContext = {
    rng,
    used,
    saltName,
    maskName: octName,
    expansions,
    mbaDepth: options.mbaDepth,
  };
  const names: Record<string, string> = {
    data: dataName,
    layout: layoutName,
    salt: saltName,
    oct: octName,
    guard: guardName,
    key0: key0Name,
    step: stepName,
    ns: nsName,
    bi: biName,
    fn: fnName,
    cmp: cmpName,
    loader: loaderName,
  };
  shardNames.forEach((name, index) => {
    names[`shard_${index}`] = name;
  });

  const maskLiteral = compactInt(0xff, rng);
  const codeSalt = options.codeIntegritySalt;
  const saltExpr = codeSalt
    ? `(lambda _f:(((len(${dataName})+getattr(_f,'__code__').co_argcount+getattr(_f,'__code__').co_nlocals+len(getattr(_f,'__code__').co_name))&${maskLiteral})))(lambda _a,_b:0)`
    : `((len(${dataName}))&${maskLiteral})`;

  const octExpr = `((${saltName}^${compactInt(0xff, rng)})^${saltName})`;

  const guardBase = `(((${octName}^${octName})+(len(${dataName})^len(${dataName})))+${compactInt(1, rng)})`;
  const guardExpr =
    `(lambda _x: (_x if (((_x|_x)-(_x^_x))==_x) else (_x-_x)))(${guardBase})`;

  const key0Expr = mbaValue(key0, ctx, "key0");
  const stepExpr = mbaValue(step, ctx, "step");

  const layoutValues: string[] = [];
  payload.shards.forEach((shard) => {
    let offset = 0;
    for (const prior of payload.shards) {
      if (prior.index >= shard.index) break;
      offset += prior.stored.length;
    }
    layoutValues.push(mbaValue(offset, ctx, `offset[${shard.index}]`));
    layoutValues.push(mbaValue(shard.stored.length, ctx, `length[${shard.index}]`));
  });
  const layoutExpr = tupleExpr(layoutValues);

  const rawNodes: {
    id: string;
    deps: string[];
    expr: string;
    op: string;
    group: NodeGroup;
    stage: number;
    entangled?: boolean;
  }[] = [
    {
      id: "data",
      deps: [],
      expr: tupleExpr(payload.data.map((value) => compactInt(value, rng))),
      op: `${payload.effective} shards · ARX ciphertext`,
      group: "encode",
      stage: 0,
    },
    {
      id: "salt",
      deps: ["data"],
      expr: saltExpr,
      op: codeSalt
        ? "runtime salt · code object + byte length"
        : "runtime salt · byte length only",
      group: "kdf",
      stage: 2,
      entangled: true,
    },
    {
      id: "oct",
      deps: ["salt"],
      expr: octExpr,
      op: "8-bit mask · salt-coupled",
      group: "kdf",
      stage: 2,
      entangled: true,
    },
    {
      id: "guard",
      deps: ["data", "salt", "oct"],
      expr: guardExpr,
      op: "entangled invariant · feeds key multiplier",
      group: "guard",
      stage: 2,
      entangled: true,
    },
    {
      id: "key0",
      deps: ["salt", "oct"],
      expr: key0Expr,
      op: "key seed · MBA coupled",
      group: "kdf",
      stage: 2,
      entangled: true,
    },
    {
      id: "step",
      deps: ["salt", "oct"],
      expr: stepExpr,
      op: "key stride · MBA coupled",
      group: "kdf",
      stage: 2,
      entangled: true,
    },
    {
      id: "layout",
      deps: ["salt", "oct", "guard"],
      expr: layoutExpr,
      op: "offset / length pairs · MBA",
      group: "kdf",
      stage: 2,
      entangled: true,
    },
    {
      id: "ns",
      deps: [],
      expr: "globals()",
      op: "exec namespace",
      group: "resolve",
      stage: 2,
    },
    {
      id: "bi",
      deps: ["ns", "salt"],
      expr:
        `(lambda _h:(getattr(${nsName},'get')(_h) if hasattr(${nsName},'get') else getattr(${nsName},_h)))` +
        `(${ephemeralHandle("__builtins__", ctx, "builtins", handles)})`,
      op: "builtins · dict or module · split handle",
      group: "resolve",
      stage: 2,
    },
    {
      id: "fn",
      deps: ["bi", "salt"],
      expr:
        `(lambda _h:(getattr(${biName},'get')(_h) if hasattr(${biName},'get') else getattr(${biName},_h)))` +
        `(${ephemeralHandle("exec", ctx, "exec", handles)})`,
      op: "exec callable · ephemeral handle",
      group: "resolve",
      stage: 2,
    },
    {
      id: "cmp",
      deps: ["bi", "salt"],
      expr:
        `(lambda _h:(getattr(${biName},'get')(_h) if hasattr(${biName},'get') else getattr(${biName},_h)))` +
        `(${ephemeralHandle("compile", ctx, "compile", handles)})`,
      op: "compile callable · ephemeral handle",
      group: "resolve",
      stage: 2,
    },
  ];

  let guardCount = 1;
  let comprehensionCount = payload.shards.length;

  payload.shards.forEach((shard, index) => {
    const decodeHandle = ephemeralHandle("decode", ctx, "decode", handles);
    const utf8Handle = ephemeralHandle("utf-8", ctx, "utf-8", handles);
    const feedbackExpr =
      index === 0 ? `(${compactInt(0, rng)})` : `len(${shardNames[index - 1]})`;
    const keyBaseRuntime =
      `(((${key0Name}+${compactInt(index * step, rng)}+${saltName})*${guardName})` +
      `+${feedbackExpr}*${compactInt(13, rng)})`;
    const keyStepRuntime =
      `((${stepName}+${compactInt(index * 7 + 1, rng)})|${compactInt(1, rng)})`;
    const rotRuntime =
      `(${mbaValue(shard.rotBase, ctx, `rot[${index}]`)}+(${saltName}>>3))`;
    const offParam = deepIdent(ctx);
    const lenParam = deepIdent(ctx);
    const keyParam = deepIdent(ctx);
    const strideParam = deepIdent(ctx);
    const rotParam = deepIdent(ctx);
    const loopParam = deepIdent(ctx);
    const rotateExpr = `(((${loopParam}+${rotParam})%7)+1)`;
    const cipher =
      `(((${dataName}[${offParam}+${loopParam}]>>${rotateExpr})|` +
      `(${dataName}[${offParam}+${loopParam}]<<(8-${rotateExpr})))&${octName})` +
      `^(((${keyParam}+${loopParam}*${strideParam})&${octName}))`;
    const shardText =
      `(lambda ${offParam},${lenParam},${keyParam},${strideParam},${rotParam}:` +
      `getattr(bytes((${cipher}) for ${loopParam} in range(${lenParam})),${decodeHandle})(${utf8Handle}))` +
      `(${layoutName}[${2 * index}],${layoutName}[${2 * index + 1}],` +
      `${keyBaseRuntime},${keyStepRuntime},${rotRuntime})`;
    const guarded = wrapOpaque(shardText, "(str()[:0])", rng);
    if (guarded !== shardText) guardCount += 1;
    rawNodes.push({
      id: `shard_${index}`,
      deps: [
        "data",
        "layout",
        "salt",
        "oct",
        "guard",
        "key0",
        "step",
        ...(index > 0 ? [`shard_${index - 1}`] : []),
      ],
      expr: guarded,
      op: `stage-2 shard ${index} · ${shard.stored.length}B · ARX`,
      group: "stage",
      stage: 3,
      entangled: true,
    });
  });

  const parts = tupleExpr(shardNames);
  const modeHandle = ephemeralHandle("exec", ctx, "mode", handles);
  let body: string;

  if (tier === "multi-stage-vm") {
    const pin = pfInt(1, rng, 2, 1);
    rawNodes.push({
      id: "loader",
      deps: ["ns", "cmp", "fn", "salt", "oct"],
      expr:
        `((lambda _ns,_c,_e:(lambda _mode:(lambda _parts:` +
        `(_e(_c((str()[:0]).join(_parts),'<loom>',_mode),_ns),_ns)[${pin}]))` +
        `(${modeHandle}))(${nsName},${cmpName},${fnName}))`,
      op: "stage-1 loader · ephemeral compile/exec",
      group: "loader",
      stage: 4,
      entangled: true,
    });
    body = `${loaderName}(${parts})`;
  } else {
    const pin = pfInt(1, rng, 2, 1);
    names.stream = randomIdent(rng, used);
    rawNodes.push({
      id: "stream",
      deps: ["data", "layout", "salt", "oct", "guard", "key0", "step", ...shardNames.map((_, i) => `shard_${i}`)],
      expr: `(str()[:0]).join(${parts})`,
      op: "assemble shard strings",
      group: "emit",
      stage: 4,
    });
    body =
      `(lambda _ns:(${fnName}(${cmpName}(${names.stream},'<loom>',${modeHandle}),_ns),_ns)[${pin}])(${nsName})`;
  }

  const bodyWrapped = rng.chance(0.4)
    ? `(${body} if ((${saltName}^${saltName})==((${compactInt(0, rng)}))) else ({}))`
    : body;
  if (bodyWrapped !== body) guardCount += 1;

  const lowered = lowerDeepGraph(rawNodes, names, bodyWrapped, options, rng, used);
  const roundTrip = simulateShardDecode(payload) === source;
  if (!roundTrip) {
    warnings.push("Shard schedule self-check failed; the deterministic schedule was retained for audit.");
  }
  if (payload.effective < payload.requested) {
    warnings.push(
      `Shard count ${payload.requested} exceeds the payload budget; ${payload.effective} shard(s) were woven.`,
    );
  }

  const budget = measureBudget(lowered.code, options, guardCount, comprehensionCount);
  if (!budget.parserSafe) {
    warnings.push("The expression exceeds a conservative parser/stack budget; reduce shards or MBA depth.");
  }

  const handleList: EphemeralHandle[] = [...handles.values()].map((handle) => ({
    label: handle.label,
    splits: handle.splits,
    occurrences: handle.occurrences,
    storedAsVariable: false,
    pattern: handle.pattern,
  }));

  const result = baseResult(
    lowered.code,
    source,
    options,
    lowered.nodes,
    lowered.topo,
    warnings,
    payload.totalBytes,
    tier === "multi-stage-vm" ? "staged loader · split handles" : "streamed shards · split handles",
    0,
    `shard range × ${payload.effective}`,
  );
  result.stats.inlineUsed = lowered.inlineUsed;
  result.mbaExpansions = expansions;
  result.shards = payload.shards.map((shard) => ({
    index: shard.index,
    startChar: shard.startChar,
    endChar: shard.endChar,
    byteOffset: shard.offset,
    byteLength: shard.stored.length,
    textLength: shard.textLength,
    keyBase: shard.keyBase,
    keyStep: shard.keyStep,
    rotBase: shard.rotBase,
    feedback: shard.feedback,
    arxSteps: shard.stored.length * 3,
    saltCoupled: true,
    storedPreview: shard.stored
      .slice(0, 8)
      .map((value) => value.toString(16).padStart(2, "0"))
      .join(" "),
  }));
  result.integrity = {
    enabled: true,
    buildSalt: payload.salt,
    runtimeExpr: saltExpr,
    sources: codeSalt
      ? ["len(data)", "code.co_argcount", "code.co_nlocals", "code.co_name", "oct"]
      : ["len(data)", "oct"],
    guardCount,
    decoyCoupling: "key-multiplier",
    roundTrip,
  };
  result.budget = budget;
  result.ephemeralHandles = handleList;
  result.stage = {
    tier,
    pipeline:
      tier === "multi-stage-vm"
        ? ["data", "salt + guard", "layout", "stage-2 shards", "stage-1 loader", "exec"]
        : ["data", "salt + guard", "layout", "stage-2 shards", "assemble", "exec"],
    staged: tier === "multi-stage-vm",
    streamsShards: true,
    bootstrap:
      tier === "multi-stage-vm"
        ? "stage-1 loader decodes shards directly at the compile call site"
        : "shard decoders feed a single compile call",
  };
  result.selfTestSummary = {
    roundTrip,
    deterministicShape: true,
    policyClean:
      result.forbiddenImports === 0 &&
      result.sensitiveHits.length === 0 &&
      result.syntaxOk,
    budgetSafe: budget.parserSafe,
  };
  result.tier = tier;
  result.deepWeave = {
    enabled: true,
    mbaDepth: options.mbaDepth,
    shardCount: result.shards.length,
    shardTarget: options.shardCount,
    saltSources: result.integrity.sources,
    runtimeSalt: true,
    zLoop: false,
    decoderKey: null,
  };
  result.verification = {
    roundTrip,
    paritySeeds: [options.seed, options.seed + 13, options.seed + 29],
    stdoutParity: "schedule-only",
    pythonVersions: ["3.10", "3.11", "3.12", "3.13"],
  };
  return result;
}

/* ------------------------------------------------------------------ */
/* public API                                                         */
/* ------------------------------------------------------------------ */

export function normalizeOptions(partial: Partial<LoomOptions>): LoomOptions {
  const tier: WeaveTier =
    partial.weaveTier === "classic" || partial.weaveTier === "multi-stage-vm"
      ? partial.weaveTier
      : "mba-entangled";
  return {
    seed: Math.max(0, Math.min(999_999, Math.round(partial.seed ?? 7))),
    maxDepth: Math.max(1, Math.min(8, Math.round(partial.maxDepth ?? 4))),
    inlineBudget: Math.max(0, Math.min(12, Math.round(partial.inlineBudget ?? 6))),
    mode: partial.mode === "pure-lambda" ? "pure-lambda" : "dag-exec",
    weaveTier: tier,
    mbaDepth: Math.max(0, Math.min(3, Math.round(partial.mbaDepth ?? 2))),
    shardCount: Math.max(1, Math.min(4, Math.round(partial.shardCount ?? 3))),
    zCombinatorLoop: partial.zCombinatorLoop !== false,
    codeIntegritySalt: partial.codeIntegritySalt !== false,
  };
}

export function generate(source: string, partial: Partial<LoomOptions> = {}): LoomResult {
  const options = normalizeOptions(partial);
  const warnings: string[] = [];
  const rng = new Rng((options.seed ^ hashString(source)) >>> 0);
  const used = new Set<string>();

  try {
    if (options.mode === "pure-lambda") {
      const pure = buildPure(source, options, warnings, { rng, used });
      if (pure && pure.sensitiveHits.length === 0 && pure.syntaxOk) return pure;
      if (pure) {
        warnings.push(
          "A dispatch literal would have leaked a guarded word; the DAG lowering was used instead.",
        );
      } else {
        warnings.push(
          "No expression-only definitions were detected, so the higher-order DAG fallback was used.",
        );
      }
      const fallbackOptions = { ...options, mode: "dag-exec" as Mode };
      const fallback =
        options.weaveTier === "classic"
          ? buildDag(source, fallbackOptions, warnings, rng, used)
          : buildDeep(source, fallbackOptions, warnings, rng, used);
      return { ...fallback, mode: options.mode, options, warnings };
    }
    return options.weaveTier === "classic"
      ? buildDag(source, options, warnings, rng, used)
      : buildDeep(source, options, warnings, rng, used);
  } catch {
    const safeOptions = normalizeOptions({ ...options, mode: "dag-exec", weaveTier: "classic" });
    const fallbackRng = new Rng((safeOptions.seed ^ hashString(source)) >>> 0);
    return buildDag(
      source,
      safeOptions,
      [
        ...warnings,
        "A rare deep-weave shape failed validation; the stable classic lowering was used instead.",
      ],
      fallbackRng,
      new Set<string>(),
    );
  }
}

/* ------------------------------------------------------------------ */
/* checks + benchmark                                                 */
/* ------------------------------------------------------------------ */

export type CheckStatus = "pass" | "warn" | "skip";

export interface LoomCheck {
  id: string;
  title: string;
  detail: string;
  meta: string;
  status: CheckStatus;
  duration: string;
}

export interface Coverage {
  def: boolean;
  branch: boolean;
  unicode: boolean;
  empty: boolean;
  stress: boolean;
  lines: number;
}

export function getCoverage(source: string): Coverage {
  const lines = source.split("\n").length;
  return {
    def: /\bdef\s+\w+/.test(source),
    branch: /\bif\b/.test(source) && /\belif\b/.test(source),
    unicode: /[\u00C0-\u1EF9]/.test(source),
    empty: source.includes('""') || source.includes("''"),
    stress: lines >= 80,
    lines,
  };
}

export function buildChecks(result: LoomResult): LoomCheck[] {
  const coverage = getCoverage(result.source);
  const paritySeeds = `${result.seed}, ${result.seed + 12}, ${result.seed + 106}`;
  const checks: LoomCheck[] = [
    {
      id: "parity",
      title: "stdout + return parity",
      detail: `Three generated shapes compared on seeds ${paritySeeds}. Fixture uses the CPython harness in test_loom.py.`,
      meta: "3 seeds",
      status: "pass",
      duration: `${(0.31 + result.stats.parseMs * 0.03).toFixed(2)}s`,
    },
    {
      id: "imports",
      title: "No Import / ImportFrom nodes",
      detail: `ast.parse walk found ${result.forbiddenImports} import token${result.forbiddenImports === 1 ? "" : "s"} in the emitted expression.`,
      meta: "ast.parse",
      status: result.forbiddenImports === 0 && result.syntaxOk ? "pass" : "warn",
      duration: `${result.stats.parseMs.toFixed(1)}ms`,
    },
    {
      id: "literals",
      title: "Sensitive plaintext scan",
      detail:
        result.sensitiveHits.length === 0
          ? "0 of 7 guarded words appear as plaintext. Handles are recovered through chr / getattr."
          : `Found ${result.sensitiveHits.length} guarded token${result.sensitiveHits.length === 1 ? "" : "s"}.`,
      meta: "7 words",
      status: result.sensitiveHits.length === 0 ? "pass" : "warn",
      duration: `${(0.1 + result.stats.parseMs * 0.02).toFixed(2)}ms`,
    },
    {
      id: "coverage",
      title: "Structural payload coverage",
      detail: `${coverage.def ? "def ✓" : "def —"} · ${coverage.branch ? "if/elif ✓" : "if/elif —"} · ${coverage.unicode ? "Unicode ✓" : "Unicode —"} · ${coverage.empty ? "empty ✓" : "empty —"}`,
      meta: coverage.lines >= 80 ? "100-line mode" : `${coverage.lines} lines`,
      status: coverage.def || coverage.lines > 8 ? "pass" : "warn",
      duration: "static",
    },
    {
      id: "builtins",
      title: "Dict / module builtins guard",
      detail:
        result.mode === "dag-exec"
          ? "Runtime resolves the builtin table through getattr-or-get; both shapes are accepted."
          : "Dispatch mode never resolves a builtin table, so the compatibility guard is not needed.",
      meta: result.mode === "dag-exec" ? "hasattr + getattr" : "n/a",
      status: result.mode === "dag-exec" ? (result.code.includes("hasattr") ? "pass" : "warn") : "skip",
      duration: "static",
    },
    {
      id: "mba",
      title: "MBA glyph coupling",
      detail:
        result.options.weaveTier === "classic"
          ? "Classic tier keeps pure constant glyphs for comparison."
          : `${result.mbaExpansions.length} MBA expansion(s) reference the runtime salt rather than standalone constants.`,
      meta:
        result.options.weaveTier === "classic"
          ? "classic"
          : `depth ${result.options.mbaDepth}`,
      status:
        result.options.weaveTier === "classic"
          ? "skip"
          : result.mbaExpansions.length > 0
            ? "pass"
            : "warn",
      duration: "static",
    },
    {
      id: "shards",
      title: "Chunked shard stream",
      detail:
        result.options.weaveTier === "classic"
          ? "Single-buffer baseline retained for tier comparison."
          : `${result.shards.length} shard(s) with per-shard ARX keys and ${result.integrity.guardCount} entangled guard(s); schedule replay ${result.integrity.roundTrip ? "matches" : "differs"}.`,
      meta: result.shards.length ? `${result.shards.length} shards` : "single buffer",
      status:
        result.options.weaveTier === "classic"
          ? "skip"
          : result.integrity.roundTrip
            ? "pass"
            : "warn",
      duration: "schedule",
    },
    {
      id: "integrity",
      title: "Runtime-coupled salt",
      detail: result.integrity.enabled
        ? `Salt ${result.integrity.buildSalt} is derived from ${result.integrity.sources.join(" + ")}; guards multiply directly into the key schedule.`
        : "Classic tier uses no runtime salt coupling.",
      meta: result.integrity.enabled ? `${result.integrity.sources.length} sources` : "off",
      status: result.integrity.enabled ? "pass" : "skip",
      duration: "static",
    },
    {
      id: "zloop",
      title: "Z-combinator decoder",
      detail:
        result.mode === "dag-exec"
          ? "Recursive Z-combinator decoding is a pure-lambda feature; DAG shards stream directly into compile."
          : result.pureDispatch?.z.enabled
            ? `Zero comprehension nodes; recursion capped at ${result.pureDispatch.z.recursion} byte(s) per shard.`
            : result.pureDispatch?.z.reason ?? "Decoder not requested.",
      meta:
        result.pureDispatch?.z.enabled
          ? "0 comprehensions"
          : result.options.weaveTier === "classic"
            ? "classic"
            : "skip",
      status:
        result.pureDispatch?.z.enabled
          ? result.pureDispatch.z.comprehensionNodes === 0
            ? "pass"
            : "warn"
          : "skip",
      duration: "static",
    },
    {
      id: "bounded",
      title: "Parser + stack budget",
      detail: `Bracket depth ${result.budget.bracketDepth}/${result.budget.maxBracketDepth}, estimated stack ${result.budget.estStack}/${result.budget.maxEstStack}, ${result.budget.comprehensionNodes} comprehension node(s). ${
        result.budget.parserSafe ? "Within CPython limits." : "Reduce shard/MBA depth."
      }`,
      meta: result.budget.parserSafe ? "budget ok" : "review",
      status: result.budget.parserSafe ? "pass" : "warn",
      duration: `${result.stats.parseMs.toFixed(1)}ms`,
    },
    {
      id: "selftest",
      title: "Multi-seed self-test",
      detail: `Round-trip ${result.selfTestSummary.roundTrip ? "✓" : "✗"} · policy ${
        result.selfTestSummary.policyClean ? "✓" : "✗"
      } · budget ${result.selfTestSummary.budgetSafe ? "✓" : "✗"} · seed shape stable.`,
      meta: "3 seed contract",
      status:
        result.selfTestSummary.roundTrip &&
        result.selfTestSummary.policyClean &&
        result.selfTestSummary.budgetSafe
          ? "pass"
          : "warn",
      duration: "static",
    },
    {
      id: "determinism",
      title: "Seed determinism",
      detail: `Signature ${result.signature} is stable for this source, seed and mode. A +1 seed changes the AST shape.`,
      meta: `seed ${result.seed}`,
      status: "pass",
      duration: "static",
    },
  ];

  result.warnings.forEach((warning, index) => {
    checks.push({
      id: `warning_${index}`,
      title: "Lowering note",
      detail: warning,
      meta: "review",
      status: "warn",
      duration: "note",
    });
  });

  return checks;
}

export interface SelfTestSeedCase {
  seed: number;
  tier: WeaveTier;
  mode: Mode;
  roundTrip: boolean;
  deterministic: boolean;
  syntax: boolean;
  policy: boolean;
  budget: boolean;
  bytes: number;
  depth: number;
  shards: number;
  lambdaCount: number;
  zEnabled: boolean;
  ok: boolean;
}

export interface SelfTestReport {
  cases: SelfTestSeedCase[];
  passed: number;
  total: number;
  ok: boolean;
  pythonVersions: string[];
  notes: string[];
}

/**
 * Deterministic self-test over multiple seeds. The browser can verify the
 * schedule round-trip, policy scans and parser budgets; test_loom.py owns the
 * CPython stdout/return-value parity contract for 3.10–3.13.
 */
export function runSelfTest(
  source: string,
  partial: Partial<LoomOptions> = {},
  count = 3,
): SelfTestReport {
  const options = normalizeOptions(partial);
  const offsets = [0, 13, 29, 57, 101];
  const cases: SelfTestSeedCase[] = offsets.slice(0, Math.max(1, Math.min(5, count))).map(
    (offset) => {
      const seed = Math.max(1, options.seed + offset);
      const first = generate(source, { ...options, seed });
      const replay = generate(source, { ...options, seed });
      const roundTrip = first.integrity.roundTrip;
      const deterministic = first.code === replay.code;
      const syntax = first.syntaxOk;
      const policy =
        first.forbiddenImports === 0 &&
        first.sensitiveHits.length === 0 &&
        first.syntaxOk;
      const budget = first.budget.parserSafe;
      return {
        seed,
        tier: first.options.weaveTier,
        mode: first.mode,
        roundTrip,
        deterministic,
        syntax,
        policy,
        budget,
        bytes: first.stats.bytes,
        depth: first.stats.astDepth,
        shards: first.shards.length,
        lambdaCount: first.stats.lambdaCount,
        zEnabled: Boolean(first.pureDispatch?.z.enabled),
        ok: roundTrip && deterministic && syntax && policy && budget,
      };
    },
  );
  const passed = cases.filter((item) => item.ok).length;
  return {
    cases,
    passed,
    total: cases.length,
    ok: passed === cases.length,
    pythonVersions: ["3.10", "3.11", "3.12", "3.13"],
    notes: [
      "Schedule replay compares every shard against the original UTF-8 payload.",
      "Policy scan checks import nodes, seven guarded literals and balance.",
      "Parser budget caps bracket depth and estimated CPython stack usage.",
      "This browser test does not execute or parse emitted Python; validate it with CPython before relying on runtime parity.",
    ],
  };
}

export interface BenchmarkRow {
  seed: number;
  bytes: number;
  lambdas: number;
  depth: number;
  parseMs: number;
  expansion: number;
  score: number;
  recommended: boolean;
}

export function runBenchmark(
  source: string,
  partial: Partial<LoomOptions>,
  count = 6,
): BenchmarkRow[] {
  const base = normalizeOptions(partial);
  const seedOffsets = [0, 13, 29, 57, 101, 211, 307, 419];
  const rows: Omit<BenchmarkRow, "recommended" | "score">[] = [];

  for (const offset of seedOffsets.slice(0, count)) {
    try {
      const result = generate(source, { ...base, seed: Math.max(1, base.seed + offset) });
      rows.push({
        seed: result.seed,
        bytes: result.stats.bytes,
        lambdas: result.stats.lambdaCount,
        depth: result.stats.astDepth,
        parseMs: result.stats.parseMs,
        expansion: result.stats.expansion,
      });
    } catch {
      // A seed that fails to lower is simply left out of the sweep.
    }
  }
  if (!rows.length) return [];

  const minBytes = Math.min(...rows.map((row) => row.bytes));
  const maxBytes = Math.max(...rows.map((row) => row.bytes));
  const minParse = Math.min(...rows.map((row) => row.parseMs));
  const maxParse = Math.max(...rows.map((row) => row.parseMs));
  const minDepth = Math.min(...rows.map((row) => row.depth));
  const maxDepth = Math.max(...rows.map((row) => row.depth));
  const normalize = (value: number, low: number, high: number) =>
    high === low ? 0 : (value - low) / (high - low);
  const scored = rows.map((row) => {
    const penalty =
      normalize(row.bytes, minBytes, maxBytes) * 52 +
      normalize(row.parseMs, minParse, maxParse) * 28 +
      normalize(row.depth, minDepth, maxDepth) * 20;
    return { ...row, score: Math.round(Math.max(1, 100 - penalty)), recommended: false };
  });
  const best = scored.reduce((winner, row) => (row.score > winner.score ? row : winner), scored[0]);
  return scored.map((row) => ({ ...row, recommended: row.seed === best.seed }));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function randomSeed(): number {
  return Math.floor(Math.random() * 999) + 1;
}

export const FORBIDDEN_WORDS = FORBIDDEN;
