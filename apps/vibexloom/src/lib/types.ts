/**
 * VibeXloom — shared type surface (no runtime, no engine logic).
 *
 * The engine itself is obfuscated Python inside an iframe (see the Pyodide
 * loader + manifest); the React UI only renders the JSON-safe shapes below.
 * Keep this file in sync with python/src/ (the obfuscated engine) — the
 * Python engine returns exactly these shapes as plain JSON.
 */

export type Mode = "dag-exec" | "pure-lambda";
export type WeaveTier = "classic" | "mba-entangled" | "multi-stage-vm";

export interface LoomOptions {
  seed: number;
  maxDepth: number;
  inlineBudget: number;
  mode: Mode;
  weaveTier: WeaveTier;
  mbaDepth: number;
  shardCount: number;
  zCombinatorLoop: boolean;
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
  stage?: number;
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

export interface ModuleFile {
  id: string;
  name: string;
  role: string;
  description: string;
  lines: number;
  bytes: number;
}
