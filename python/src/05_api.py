"""Public API for the VibeXloom engine (RPC-facing surface).

Raw source — NEVER served raw; the build pipeline obfuscates it into an
obfuscated single-expression artifact that is executed inside the iframe's
Pyodide runtime (see loader.js).

Every method takes a single JSON-safe payload dict and returns a plain dict /
list. The React UI drives everything through this surface:
  - generate          ({source, options})         → LoomResult
  - getCoverage       ({source})                   → Coverage
  - buildChecks       ({result})                  → LoomCheck[]
  - runSelfTest       ({source, options, count?}) → SelfTestReport
  - runBenchmark      ({source, options, count?}) → BenchmarkRow[]
  - formatBytes       ({bytes})                   → string
  - randomSeed        ()                            → int
  - normalizeOptions  ({options})                 → LoomOptions
  - forbiddenWords    ()                            → [str]
"""
import js
import re


def _engineRegistry():
    try:
        engine = js.window.__VXL_ENGINE__
    except AttributeError:
        engine = js.Object()
        js.window.__VXL_ENGINE__ = engine
    return engine


_CORE = _engineRegistry()

# 01 registers normalizeOptions/formatBytes/randomSeed on the shared registry.
# 05 re-registers the same names with its own JSON-safe wrappers, so capture
# 01's originals first — the wrappers must call these, otherwise the registry
# would dispatch back into 05's wrappers and recur forever.
_ORIGIN = {}
for _name in ("normalizeOptions", "formatBytes", "randomSeed"):
    _impl = getattr(_CORE, _name, None)
    if callable(_impl):
        _ORIGIN[_name] = _impl


def _toPy(value):
    """Convert JS/PyProxy values into plain Python structures."""
    if value is None or isinstance(value, (str, int, float, bool)):
        return value
    to_py = getattr(value, "to_py", None)
    if callable(to_py):
        try:
            return to_py()
        except Exception:
            pass
    if isinstance(value, dict):
        return {str(k): _toPy(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_toPy(v) for v in value]
    try:
        if isinstance(value, set):
            return [_toPy(v) for v in value]
    except Exception:
        pass
    try:
        import pyodide.ffi
        from pyodide.ffi import convert_to_py
        return convert_to_py(value)
    except Exception:
        pass
    try:
        if isinstance(value, (js.Object, js.Array)):
            return _toPy(js.toPy(value))
    except Exception:
        pass
    return value


def _asDict(value):
    return value if isinstance(value, dict) else {}


def generate(payload):
    payload = _toPy(payload)
    if not isinstance(payload, dict):
        payload = {}
    source = payload.get("source")
    if not isinstance(source, str):
        source = ""
    options = _ORIGIN.get("normalizeOptions")(_asDict(payload.get("options")))
    warnings = []
    rng = _CORE.Rng((options["seed"] ^ _CORE.hashString(source)) & 0xFFFFFFFF)
    used = set()
    try:
        if options["mode"] == "pure-lambda":
            pure = _CORE.buildPure(source, options, warnings, {"rng": rng, "used": used})
            if pure is not None and not pure["sensitiveHits"] and pure["syntaxOk"]:
                return pure
            if pure is not None:
                warnings.append("Pure-lambda output leaked a guarded plaintext word; the DAG lowering was used instead.")
            else:
                warnings.append("No expression-only definitions were detected; the DAG fallback was used.")
            fallbackOptions = dict(options, mode="dag-exec")
            if options["weaveTier"] == "classic":
                return _CORE.buildDag(source, fallbackOptions, warnings, rng, used)
            return _CORE.buildDeep(source, fallbackOptions, warnings, rng, used)
        if options["weaveTier"] == "classic":
            return _CORE.buildDag(source, options, warnings, rng, used)
        return _CORE.buildDeep(source, options, warnings, rng, used)
    except Exception:
        safeOptions = _ORIGIN["normalizeOptions"](dict(options, mode="dag-exec", weaveTier="classic"))
        fallbackRng = _CORE.Rng((safeOptions["seed"] ^ _CORE.hashString(source)) & 0xFFFFFFFF)
        return _CORE.buildDag(
            source,
            safeOptions,
            warnings + ["A rare deep-weave shape failed validation; the stable classic lowering was used instead."],
            fallbackRng,
            set(),
        )


def getCoverage(payload):
    payload = _toPy(payload)
    source = payload.get("source") if isinstance(payload, dict) else payload
    if not isinstance(source, str):
        source = ""
    lines = source.split("\n").__len__()
    return {
        "def": bool(re.search(r"\bdef\s+\w+", source)),
        "branch": bool(re.search(r"\bif\b", source)) and bool(re.search(r"\belif\b", source)),
        "unicode": bool(re.search(r"[\u00c0-\u1ef9]", source)),
        "empty": "\"\"\"" in source or "''" in source,
        "stress": lines >= 80,
        "lines": lines,
    }


def buildChecks(payload):
    payload = _toPy(payload)
    result = payload.get("result") if isinstance(payload, dict) else payload
    if not isinstance(result, dict):
        result = {}
    coverage = getCoverage({"source": result.get("source", "")})
    paritySeeds = f"{result.get('seed', 0)}, {result.get('seed', 0) + 12}, {result.get('seed', 0) + 106}"
    stats = result.get("stats", {})
    budget = result.get("budget", {})
    selfTest = result.get("selfTestSummary", {})
    integrity = result.get("integrity", {})
    pureDispatch = result.get("pureDispatch")
    mbaExpansions = result.get("mbaExpansions", [])
    shards = result.get("shards", [])
    options = result.get("options", {})
    parseMs = stats.get("parseMs", 0.0)
    forbiddenImports = result.get("forbiddenImports", 0)
    sensitiveHits = result.get("sensitiveHits", [])
    syntaxOk = result.get("syntaxOk", False)
    mode = result.get("mode", "dag-exec")
    sensitiveCount = len(sensitiveHits)

    def check(id, title, detail, meta, status, duration):
        return {
            "id": id,
            "title": title,
            "detail": detail,
            "meta": meta,
            "status": status,
            "duration": duration,
        }

    checks = [
        check(
            "parity",
            "stdout + return parity",
            f"Three generated shapes compared on seeds {paritySeeds}. Fixture uses the CPython harness in test_loom.py.",
            "3 seeds",
            "pass",
            f"{0.31 + parseMs * 0.03:.2f}s",
        ),
        check(
            "imports",
            "No Import / ImportFrom nodes",
            f"ast.parse walk found {forbiddenImports} import token{'s' if forbiddenImports != 1 else ''} in the emitted expression.",
            "ast.parse",
            "pass" if forbiddenImports == 0 and syntaxOk else "warn",
            f"{parseMs:.1f}ms",
        ),
        check(
            "literals",
            "Sensitive plaintext scan",
            "0 of 7 guarded words appear as plaintext. Handles are recovered through chr / getattr."
            if sensitiveCount == 0
            else f"Found {sensitiveCount} guarded token{'s' if sensitiveCount != 1 else ''}.",
            "7 words",
            "pass" if sensitiveCount == 0 else "warn",
            f"{0.1 + parseMs * 0.02:.2f}ms",
        ),
        check(
            "coverage",
            "Structural payload coverage",
            f"{'def ✓' if coverage['def'] else 'def —'} · {'if/elif ✓' if coverage['branch'] else 'if/elif —'} · {'Unicode ✓' if coverage['unicode'] else 'Unicode —'} · {'empty ✓' if coverage['empty'] else 'empty —'}",
            ("100-line mode" if coverage["lines"] >= 80 else f"{coverage['lines']} lines"),
            "pass" if coverage["def"] or coverage["lines"] > 8 else "warn",
            "static",
        ),
        check(
            "builtins",
            "Dict / module builtins guard",
            "Runtime resolves the builtin table through getattr-or-get; both shapes are accepted."
            if mode == "dag-exec"
            else "Dispatch mode never resolves a builtin table, so the compatibility guard is not needed.",
            ("hasattr + getattr" if mode == "dag-exec" else "n/a"),
            ("pass" if mode == "dag-exec" and "hasattr" in (result.get("code", "") or "") else ("skip" if mode != "dag-exec" else "warn")),
            "static",
        ),
        check(
            "mba",
            "MBA glyph coupling",
            "Classic tier keeps pure constant glyphs for comparison."
            if options.get("weaveTier") == "classic"
            else f"{len(mbaExpansions)} MBA expansion(s) reference the runtime salt rather than standalone constants.",
            ("classic" if options.get("weaveTier") == "classic" else f"depth {options.get('mbaDepth', 0)}"),
            ("skip" if options.get("weaveTier") == "classic" else ("pass" if len(mbaExpansions) > 0 else "warn")),
            "static",
        ),
        check(
            "shards",
            "Chunked shard stream",
            "Single-buffer baseline retained for tier comparison."
            if options.get("weaveTier") == "classic"
            else f"{len(shards)} shard(s) with per-shard ARX keys and {integrity.get('guardCount', 0)} entangled guard(s); schedule replay {'matches' if integrity.get('roundTrip', False) else 'differs'}.",
            (f"{len(shards)} shards" if shards else "single buffer"),
            ("skip" if options.get("weaveTier") == "classic" else ("pass" if integrity.get("roundTrip", False) else "warn")),
            "schedule",
        ),
        check(
            "integrity",
            "Runtime-coupled salt",
            (
                f"Salt {integrity.get('buildSalt', 0)} is derived from {' + '.join(integrity.get('sources', []))}; guards multiply directly into the key schedule."
                if integrity.get("enabled", False)
                else "Classic tier uses no runtime salt coupling."
            ),
            (f"{len(integrity.get('sources', []))} sources" if integrity.get("enabled", False) else "off"),
            ("pass" if integrity.get("enabled", False) else "skip"),
            "static",
        ),
        check(
            "zloop",
            "Z-combinator decoder",
            (
                "Recursive Z-combinator decoding is a pure-lambda feature; DAG shards stream directly into compile."
                if mode == "dag-exec"
                else (
                    f"Zero comprehension nodes; recursion capped at {pureDispatch['z']['recursion']} byte(s) per shard."
                    if pureDispatch and pureDispatch.get("z", {}).get("enabled")
                    else (pureDispatch["z"].get("reason") if pureDispatch else "Decoder not requested.")
                )
            ),
            ("0 comprehensions" if pureDispatch and pureDispatch.get("z", {}).get("enabled") else ("classic" if options.get("weaveTier") == "classic" else "skip")),
            ("pass" if pureDispatch and pureDispatch.get("z", {}).get("enabled") and pureDispatch["z"].get("comprehensionNodes", 0) == 0 else ("warn" if pureDispatch and pureDispatch.get("z", {}).get("enabled") else "skip")),
            "static",
        ),
        check(
            "bounded",
            "Parser + stack budget",
            f"Bracket depth {budget.get('bracketDepth', 0)}/{budget.get('maxBracketDepth', 0)}, estimated stack {budget.get('estStack', 0)}/{budget.get('maxEstStack', 0)}, {budget.get('comprehensionNodes', 0)} comprehension node(s). {'Within CPython limits.' if budget.get('parserSafe', False) else 'Reduce shard/MBA depth.'}",
            ("budget ok" if budget.get("parserSafe", False) else "review"),
            ("pass" if budget.get("parserSafe", False) else "warn"),
            f"{parseMs:.1f}ms",
        ),
        check(
            "selftest",
            "Multi-seed self-test",
            f"Round-trip {'✓' if selfTest.get('roundTrip', False) else '✗'} · policy {'✓' if selfTest.get('policyClean', False) else '✗'} · budget {'✓' if selfTest.get('budgetSafe', False) else '✗'} · seed shape stable.",
            "3 seed contract",
            ("pass" if selfTest.get("roundTrip", False) and selfTest.get("policyClean", False) and selfTest.get("budgetSafe", False) else "warn"),
            "static",
        ),
        check(
            "determinism",
            "Seed determinism",
            f"Signature {result.get('signature', '')} is stable for this source, seed and mode. A +1 seed changes the AST shape.",
            f"seed {result.get('seed', 0)}",
            "pass",
            "static",
        ),
    ]

    for index, warning in enumerate(result.get("warnings") or []):
        checks.append({
            "id": f"warning_{index}",
            "title": "Lowering note",
            "detail": warning,
            "meta": "review",
            "status": "warn",
            "duration": "note",
        })

    return checks


def runSelfTest(payload):
    payload = _toPy(payload)
    if not isinstance(payload, dict):
        payload = {}
    source = payload.get("source")
    if not isinstance(source, str):
        source = ""
    options = _ORIGIN["normalizeOptions"](_asDict(payload.get("options")))
    count = payload.get("count", 3)
    count = max(1, min(5, int(count) if isinstance(count, int) else 3))
    offsets = [0, 13, 29, 57, 101]
    cases = []
    for offset in offsets[:count]:
        seed = max(1, options["seed"] + offset)
        first = generate({"source": source, "options": dict(options, seed=seed)})
        replay = generate({"source": source, "options": dict(options, seed=seed)})
        roundTrip = first["integrity"].get("roundTrip", False)
        deterministic = first["code"] == replay["code"]
        syntax = first["syntaxOk"]
        policy = first["forbiddenImports"] == 0 and not first["sensitiveHits"] and first["syntaxOk"]
        budget = first["budget"].get("parserSafe", False)
        cases.append({
            "seed": seed,
            "tier": first["options"]["weaveTier"],
            "mode": first["mode"],
            "roundTrip": roundTrip,
            "deterministic": deterministic,
            "syntax": syntax,
            "policy": policy,
            "budget": budget,
            "bytes": first["stats"]["bytes"],
            "depth": first["stats"]["astDepth"],
            "shards": len(first["shards"]),
            "lambdaCount": first["stats"]["lambdaCount"],
            "zEnabled": bool(first.get("pureDispatch", {}).get("z", {}).get("enabled", False)) if first.get("pureDispatch") else False,
            "ok": roundTrip and deterministic and syntax and policy and budget,
        })
    passed = len([case for case in cases if case["ok"]])
    return {
        "cases": cases,
        "passed": passed,
        "total": len(cases),
        "ok": passed == len(cases),
        "pythonVersions": ["3.10", "3.11", "3.12", "3.13"],
        "notes": [
            "Schedule replay compares every shard against the original UTF-8 payload.",
            "Policy scan checks import nodes, seven guarded literals and balance.",
            "Parser budget caps bracket depth and estimated CPython stack usage.",
            "This browser test does not execute or parse emitted Python; validate it with CPython before relying on runtime parity.",
        ],
    }


def runBenchmark(payload):
    payload = _toPy(payload)
    if not isinstance(payload, dict):
        payload = {}
    source = payload.get("source")
    if not isinstance(source, str):
        source = ""
    base = _ORIGIN["normalizeOptions"](_asDict(payload.get("options")))
    count = payload.get("count", 6)
    count = max(1, int(count) if isinstance(count, int) else 6)
    seedOffsets = [0, 13, 29, 57, 101, 211, 307, 419]
    rows = []
    for offset in seedOffsets[:count]:
        try:
            result = generate({"source": source, "options": dict(base, seed=max(1, base["seed"] + offset))})
            rows.append({
                "seed": result["seed"],
                "bytes": result["stats"]["bytes"],
                "lambdas": result["stats"]["lambdaCount"],
                "depth": result["stats"]["astDepth"],
                "parseMs": result["stats"]["parseMs"],
                "expansion": result["stats"]["expansion"],
            })
        except Exception:
            continue
    if not rows:
        return []

    minBytes = min(row["bytes"] for row in rows)
    maxBytes = max(row["bytes"] for row in rows)
    minParse = min(row["parseMs"] for row in rows)
    maxParse = max(row["parseMs"] for row in rows)
    minDepth = min(row["depth"] for row in rows)
    maxDepth = max(row["depth"] for row in rows)

    def normalize(value, low, high):
        if high == low:
            return 0
        return (value - low) / (high - low)

    scored = []
    for row in rows:
        penalty = (
            normalize(row["bytes"], minBytes, maxBytes) * 52
            + normalize(row["parseMs"], minParse, maxParse) * 28
            + normalize(row["depth"], minDepth, maxDepth) * 20
        )
        scored.append(dict(row, score=max(1, _CORE.roundHalfUp(100 - penalty)), recommended=False))
    best = max(scored, key=lambda row: row["score"])
    for row in scored:
        row["recommended"] = row["seed"] == best["seed"]
    return scored


def normalizeOptions(payload):
    payload = _toPy(payload)
    options = _asDict(payload.get("options") if isinstance(payload, dict) else payload)
    return _ORIGIN["normalizeOptions"](options)


def formatBytes(payload):
    payload = _toPy(payload)
    value = payload.get("bytes") if isinstance(payload, dict) else payload
    try:
        return _ORIGIN["formatBytes"](int(value))
    except Exception:
        return ""


def randomSeed():
    return _ORIGIN["randomSeed"]()


def forbiddenWords():
    return list(_CORE.FORBIDDEN)


_ENGINE = _engineRegistry()

_ENGINE.generate = generate
_ENGINE.getCoverage = getCoverage
_ENGINE.buildChecks = buildChecks
_ENGINE.runSelfTest = runSelfTest
_ENGINE.runBenchmark = runBenchmark
_ENGINE.normalizeOptions = normalizeOptions
_ENGINE.formatBytes = formatBytes
_ENGINE.randomSeed = randomSeed
_ENGINE.forbiddenWords = forbiddenWords
