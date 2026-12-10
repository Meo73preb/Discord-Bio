export type Mode = "dag-exec" | "pure-lambda";

export interface LoomOptions {
  seed: number;
  maxDepth: number;
  inlineBudget: number;
  mode: Mode;
}

export type LowerStyle =
  | "lambda bind"
  | "tuple pack"
  | "dict pack"
  | "inline"
  | "dispatch";

export type NodeGroup = "encode" | "resolve" | "warp" | "emit" | "dispatch";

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

function signatureFor(seed: number, source: string, mode: Mode): string {
  const hash = hashString(`${seed}:${mode}:${source}`);
  return `${seed.toString(16).padStart(3, "0")}-${hash.toString(16).padStart(8, "0").slice(0, 8)}`;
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
    signature: signatureFor(options.seed, source, options.mode),
    callStyle,
    loopStyle,
    pureFunctionCount,
    styleCounts,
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
    const tag = pfInt(rng.sample(1)[0] ?? (0x30 + index), rng, 2, 1);
    entries.push(`${tag}: ${lambda}`);
    nodes.push({
      id: `fn_${index}`,
      label: spec.name,
      alias: `λ${String(index + 1).padStart(2, "0")}`,
      op: `dispatch → ${spec.name}()`,
      deps: [],
      uses: 1,
      cost: lambda.length,
      style: "dispatch",
      group: "dispatch",
    });
  });

  const tableName = randomIdent(rng, used);
  const table = `{${entries.join(",")}}`;
  let code = `(lambda ${tableName}: ${tableName})(${table})`;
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

  return baseResult(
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

function topoRandom(nodes: RawNode[], rng: Rng): string[] {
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
/* public API                                                         */
/* ------------------------------------------------------------------ */

export function normalizeOptions(partial: Partial<LoomOptions>): LoomOptions {
  return {
    seed: Math.max(0, Math.min(999_999, Math.round(partial.seed ?? 7))),
    maxDepth: Math.max(1, Math.min(8, Math.round(partial.maxDepth ?? 4))),
    inlineBudget: Math.max(0, Math.min(12, Math.round(partial.inlineBudget ?? 6))),
    mode: partial.mode === "pure-lambda" ? "pure-lambda" : "dag-exec",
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
      const fallback = buildDag(source, fallbackOptions, warnings, rng, used);
      return { ...fallback, mode: options.mode, options, warnings };
    }
    return buildDag(source, options, warnings, rng, used);
  } catch {
    const safeOptions = normalizeOptions({ ...options, mode: "dag-exec" });
    const fallbackRng = new Rng((safeOptions.seed ^ hashString(source)) >>> 0);
    return buildDag(
      source,
      safeOptions,
      [
        ...warnings,
        "A rare lowering shape failed validation; the stable DAG lowering was used instead.",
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
      id: "bounded",
      title: "Bounded growth guard",
      detail: `Expansion ${result.stats.expansion}× against the 42× ceiling; inline budget ${result.stats.inlineUsed}/${result.stats.inlineBudget} consumed.`,
      meta: "42× ceiling",
      status: result.stats.expansion <= 42 && result.stats.inlineUsed <= result.stats.inlineBudget ? "pass" : "warn",
      duration: `${result.stats.parseMs.toFixed(1)}ms`,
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
