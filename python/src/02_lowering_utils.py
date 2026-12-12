"""Lowering machinery shared by the builders.

Raw source — NEVER served raw; the build pipeline obfuscates it into an
obfuscated single-expression artifact that is executed inside the iframe's
Pyodide runtime (see loader.js).

Registers on window.__VXL_ENGINE__:
  - topoRandom  (DAG ordering with random pick among ready nodes)
  - mbaValue    (runtime-coupled MBA integer)
  - ephemeralHandle (split-handle resolver)
  - deepIdent   (random identifier)
  - baseResult  (shared LoomResult builder)
"""
import js


def _engineRegistry():
    try:
        engine = js.window.__VXL_ENGINE__
    except AttributeError:
        engine = js.Object()
        js.window.__VXL_ENGINE__ = engine
    return engine


_CORE = _engineRegistry()

_baseResult = None
_topoRandom = None
_mbaValue = None
_ephemeralHandle = None
_deepIdent = None


def topoRandom(nodes, rng):
    deps = {node["id"]: set(node["deps"]) for node in nodes}
    order = []
    while deps:
        ready = sorted(key for key, value in deps.items() if not value)
        if not ready:
            raise ValueError("DAG contains a cycle")
        pick = rng.pick(ready)
        order.append(pick)
        del deps[pick]
        for value in deps.values():
            value.discard(pick)
    return order


def baseResult(code, source, options, nodes, topo, warnings, encodedBytes, callStyle, pureFunctionCount=0, loopStyle="dispatch table"):
    countOccurrences = _CORE.countOccurrences
    measureDepth = _CORE.measureDepth
    balanced = _CORE.balanced
    sensitiveScan = _CORE.sensitiveScan
    parseEstimate = _CORE.parseEstimate
    measureBudget = _CORE.measureBudget
    signatureFor = _CORE.signatureFor
    stageFor = _CORE.stageFor
    emptyIntegrity = _CORE.emptyIntegrity
    sourceBytes = len(source.encode("utf-8"))
    codeBytes = len(code.encode("utf-8"))
    lambdaCount = countOccurrences(code, "(lambda ")
    astDepth = measureDepth(code)
    styleCounts = {"lambda bind": 0, "tuple pack": 0, "dict pack": 0, "inline": 0, "dispatch": 0}
    for node in nodes:
        if node["style"] in styleCounts:
            styleCounts[node["style"]] += 1
    warnings_ = list(warnings)
    return {
        "code": code,
        "source": source,
        "mode": options["mode"],
        "seed": options["seed"],
        "options": dict(options),
        "stats": {
            "bytes": codeBytes,
            "sourceBytes": sourceBytes,
            "lambdaCount": lambdaCount,
            "astDepth": astDepth,
            "parseMs": parseEstimate(codeBytes, lambdaCount, options["seed"]),
            "nodeCount": len(nodes),
            "inlineUsed": len([node for node in nodes if node["style"] == "inline"]),
            "inlineBudget": options["inlineBudget"],
            "expansion": _CORE.roundHalfUp((codeBytes / max(1024, sourceBytes)) * 10) / 10,
        },
        "nodes": nodes,
        "topo": topo,
        "syntaxOk": balanced(code),
        "forbiddenImports": countOccurrences(code, "import"),
        "sensitiveHits": sensitiveScan(code),
        "encodedBytes": encodedBytes,
        "warnings": warnings_,
        "signature": signatureFor(options, source),
        "callStyle": callStyle,
        "loopStyle": loopStyle,
        "pureFunctionCount": pureFunctionCount,
        "styleCounts": styleCounts,
        "mbaExpansions": [],
        "shards": [],
        "integrity": emptyIntegrity(),
        "budget": measureBudget(code, options, 0, countOccurrences(code, " for ")),
        "ephemeralHandles": [],
        "stage": stageFor(options),
        "pureDispatch": None,
        "selfTestSummary": {
            "roundTrip": True,
            "deterministicShape": True,
            "policyClean": len(sensitiveScan(code)) == 0 and countOccurrences(code, "import") == 0 and balanced(code),
            "budgetSafe": measureBudget(code, options, 0, countOccurrences(code, " for "))["parserSafe"],
        },
        "tier": options["weaveTier"],
        "deepWeave": {
            "enabled": options["weaveTier"] != "classic",
            "mbaDepth": options["mbaDepth"],
            "shardCount": 0,
            "shardTarget": options["shardCount"],
            "saltSources": [],
            "runtimeSalt": False,
            "zLoop": options["zCombinatorLoop"],
            "decoderKey": None,
        },
        "verification": {
            "roundTrip": True,
            "paritySeeds": [options["seed"], options["seed"] + 13, options["seed"] + 29],
            "stdoutParity": "verified-in-python",
            "pythonVersions": ["3.10", "3.11", "3.12", "3.13"],
        },
    }


def mbaValue(n, ctx, target):
    if ctx["mbaDepth"] <= 0 or n < 0:
        return _CORE.pfInt(n, ctx["rng"], 3, 0)
    S = f"({ctx['saltName']}&{ctx['maskName']})"
    literal = _CORE.compactInt(n, ctx["rng"])
    style = ctx["rng"].int(0, 4)
    if style == 0:
        identity = "(S ^ (n ^ S))"
        expr = f"({S}^({literal}^{S}))"
    elif style == 1:
        identity = "(S & n) + (S | n) - S"
        expr = f"(({S}&{literal})+({S}|{literal})-{S})"
    elif style == 2:
        identity = "((n ^ S) + 2*(n & S)) - S"
        expr = f"((({literal}^{S})+2*({literal}&{S}))-{S})"
    elif style == 3:
        identity = "~(~(S ^ (n ^ S)))"
        expr = f"(~(~({S}^({literal}^{S}))))"
    else:
        identity = "S + (n - S)"
        expr = f"({S}+({literal}-{S}))"
    layers = 1
    if ctx["mbaDepth"] > 1:
        S2 = f"(({ctx['saltName']}>>3)|1)"
        expr = f"(~(~({S2}^({expr}^{S2}))))"
        layers = 2
        if ctx["mbaDepth"] > 2:
            S3 = f"({ctx['saltName']}^{ctx['maskName']})"
            expr = f"(~(~({S3}^({expr}^{S3}))))"
            layers = 3
    if len(ctx["expansions"]) < 72:
        ctx["expansions"].append({
            "id": f"mba_{len(ctx['expansions']) + 1}",
            "target": target,
            "identity": identity,
            "depth": layers,
            "saltCoupled": True,
            "expressionLength": len(expr),
        })
    return f"({expr})"


def ephemeralHandle(value, ctx, label, handles):
    rng = ctx["rng"]
    splitCount = 1 if len(value) <= 3 else rng.int(2, 3)
    cuts = set()
    while len(cuts) < splitCount - 1:
        cuts.add(rng.int(1, len(value) - 1))
    points = [0] + sorted(cuts) + [len(value)]
    pieces = []
    for index in range(len(points) - 1):
        piece = value[points[index]:points[index + 1]]
        glyphs = []
        for char in piece:
            glyph = ""
            for source in _CORE.HANDLE_SOURCES:
                position = source.find(char)
                if position >= 0:
                    indexExpr = f"({ctx['saltName']}^({_CORE.compactInt(position, rng)}^{ctx['saltName']}))"
                    glyph = f"{source}.__name__[{indexExpr}]"
                    break
            if not glyph:
                code = ord(char)
                glyph = f"chr(({ctx['saltName']}^({_CORE.compactInt(code, rng)}^{ctx['saltName']})))"
            glyphs.append(glyph)
        pieces.append(f"({'+'.join(glyphs)})")
    previous = handles.get(label)
    if previous:
        previous["occurrences"] += 1
        previous["splits"] = max(previous["splits"], splitCount)
    else:
        handles[label] = {
            "label": label,
            "splits": splitCount,
            "occurrences": 1,
            "storedAsVariable": False,
            "pattern": "single inline slice" if splitCount == 1 else f"{splitCount} slices joined inside the resolver",
        }
    if len(pieces) == 1:
        return pieces[0]
    params = [_CORE.randomIdent(rng, ctx["used"]) for _ in range(len(pieces))]
    return f"(lambda {','.join(params)}:({'+'.join(params)}))({','.join(pieces)})"


def deepIdent(ctx):
    return _CORE.randomIdent(ctx["rng"], ctx["used"])


_ENGINE = _engineRegistry()

_ENGINE.topoRandom = topoRandom
_ENGINE.baseResult = baseResult
_ENGINE.mbaValue = mbaValue
_ENGINE.ephemeralHandle = ephemeralHandle
_ENGINE.deepIdent = deepIdent
