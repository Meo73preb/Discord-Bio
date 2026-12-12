"""Pure-lambda lowering: specs parser, Z-combinator decoder, closure-table builder.

Raw source — NEVER served raw; the build pipeline obfuscates it into an
obfuscated single-expression artifact that is executed inside the iframe's
Pyodide runtime (see loader.js).

Registers on window.__VXL_ENGINE__:
  - parsePureFunctions  (def-spec extraction)
  - encodeZPayload / simulateZDecode / zCombinatorExpression (Z decoder)
  - buildPure           (pure-lambda pipeline)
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


def parsePureFunctions(source):
    lines = source.replace("\r\n", "\n").split("\n")
    specs = []
    index = 0
    total = len(lines)
    while index < total:
        header = re.match(
            r"^(\s*)def\s+([A-Za-z_]\w*)\s*\((.*?)\)\s*(?:->[^:]+)?:\s*$",
            lines[index],
        )
        if not header:
            index += 1
            continue
        defIndent = len(header.group(1))
        bodyLines = []
        cursor = index + 1
        while cursor < total:
            line = lines[cursor]
            if not line.strip():
                bodyLines.append("")
                cursor += 1
                continue
            indent = len(line) - len(line.lstrip())
            if indent <= defIndent:
                break
            bodyLines.append(line)
            cursor += 1
        index = cursor

        content = [line for line in bodyLines if line.strip()]
        if not content:
            continue
        baseIndent = min(len(line) - len(line.lstrip()) for line in content)
        dedented = [line[baseIndent:] for line in bodyLines]

        branches = []
        fallback = None
        mode = "none"
        cond = None
        supported = True

        for line in dedented:
            trimmed = line.strip()
            if not trimmed or trimmed.startswith("#"):
                continue
            m = re.match(r"^if\s+(.+):$", trimmed)
            if m:
                cond = m.group(1).strip()
                mode = "if"
                continue
            m = re.match(r"^elif\s+(.+):$", trimmed)
            if m:
                cond = m.group(1).strip()
                mode = "if"
                continue
            if trimmed == "else:":
                cond = None
                mode = "else"
                continue
            m = re.match(r"^return\s+(.+)$", trimmed)
            if m:
                expression = m.group(1).strip()
                if mode == "if" and cond:
                    branches.append({"cond": cond, "expr": expression})
                else:
                    fallback = expression
                mode = "none"
                cond = None
                continue
            supported = False
            break

        if not supported or (not branches and fallback is None):
            continue
        specs.append({
            "name": header.group(2),
            "params": _CORE.stripAnnotations(header.group(3)),
            "branches": branches,
            "fallback": fallback,
            "bodyLength": len(content),
        })
    return specs


def encodeZPayload(source, options, rng, key0, step):
    chars = list(source)
    requested = max(1, min(4, options["shardCount"]))
    effective = max(1, min(requested, -(-len(chars) // 2) or 1))
    chunks = _CORE.splitChars(chars, effective)
    encodedChunks = []
    totalBytes = 0
    for chunk in chunks:
        bytes_ = "".join(chunk).encode("utf-8")
        encodedChunks.append(bytes_)
        totalBytes += len(bytes_)
    salt = (totalBytes + 2 + 2 + 8) & 0xFF if options["codeIntegritySalt"] else totalBytes & 0xFF
    shards = []
    data = []
    offset = 0
    feedback = 0
    for index, bytes_ in enumerate(encodedChunks):
        keyBase = (key0 + index * step + salt) & 0xFF
        keyStep = (step + index * 7 + 1) | 1
        rotBase = rng.int(0, 6)
        previous = 0
        stored = []
        for position, byte in enumerate(bytes_):
            rotate = ((position + rotBase + (salt >> 3)) % 7) + 1
            key = (keyBase + feedback * 13 + position * keyStep + previous) & 0xFF
            previous = byte
            stored.append(_CORE.rotl8(byte ^ key, rotate))
        shards.append({
            "index": index,
            "stored": stored,
            "text": "".join(chunks[index]),
            "keyBase": keyBase,
            "keyStep": keyStep,
            "rotBase": rotBase,
            "feedback": feedback,
            "offset": offset,
        })
        data.extend(stored)
        offset += len(stored)
        feedback = len(chunks[index])
    return {"shards": shards, "data": data, "salt": salt, "totalBytes": totalBytes}


def simulateZDecode(payload):
    previousText = ""
    output = ""
    for shard in payload["shards"]:
        bytes_ = []
        previous = 0
        feedback = len(previousText)
        for position in range(len(shard["stored"])):
            rotate = ((position + shard["rotBase"] + (payload["salt"] >> 3)) % 7) + 1
            value = shard["stored"][position]
            raw = ((value >> rotate) | (value << (8 - rotate))) & 0xFF
            key = (shard["keyBase"] + feedback * 13 + position * shard["keyStep"] + previous) & 0xFF
            byte = raw ^ key
            bytes_.append(byte)
            previous = byte
        try:
            previousText = bytes(bytes_).decode("utf-8")
        except Exception:
            return ""
        output += previousText
    return output


def zCombinatorExpression(payload, ctx, handles):
    dataParam = _CORE.deepIdent(ctx)
    saltParam = _CORE.deepIdent(ctx)
    decodeHandle = _CORE.ephemeralHandle("decode", ctx, "decode", handles)
    utf8Handle = _CORE.ephemeralHandle("utf-8", ctx, "utf-8", handles)
    dataTuple = _CORE.tupleExpr([_CORE.compactInt(value, ctx["rng"]) for value in payload["data"]])
    codeSaltExpr = (
        "(getattr((lambda _a,_b:0).__code__,'co_argcount')+getattr((lambda _a,_b:0).__code__,'co_nlocals')+len((lambda _a,_b:0).__code__.co_name))"
        if ctx["saltCoupled"]
        else "0"
    )
    saltExpr = f"(((len({dataParam})+{codeSaltExpr})&255))"
    shardNames = [_CORE.deepIdent(ctx) for _ in range(len(payload["shards"]))]

    def decodeShard(shard, feedbackName):
        loop = _CORE.deepIdent(ctx)
        acc = _CORE.deepIdent(ctx)
        prev = _CORE.deepIdent(ctx)
        stepParam = _CORE.deepIdent(ctx)
        value = _CORE.deepIdent(ctx)
        rotate = f"((({loop}+{_CORE.compactInt(shard['rotBase'], ctx['rng'])}+({saltParam}>>3))%7)+1)"
        byteExpr = (
            f"((({dataParam}[{_CORE.compactInt(shard['offset'], ctx['rng'])}+{loop}]>>{rotate})|"
            f"({dataParam}[{_CORE.compactInt(shard['offset'], ctx['rng'])}+{loop}]<<(8-{rotate})))&255)"
            f"^((({_CORE.compactInt(shard['keyBase'], ctx['rng'])}+{feedbackName}*13+"
            f"{loop}*{_CORE.compactInt(shard['keyStep'], ctx['rng'])}+{prev})&255))"
        )
        length = _CORE.compactInt(len(shard["stored"]), ctx["rng"])
        z = (
            "(lambda _f:(lambda _x:_f(lambda *a:_x(_x)(*a)))(lambda _x:_f(lambda *a:_x(_x)(*a))))"
            f"((lambda {stepParam}: lambda {loop},{acc},{prev}:"
            f"({acc} if {loop}>={length} else (lambda {value}:"
            f"{stepParam}({loop}+1,{acc}+({value},),{value}))({byteExpr}))))"
            f"(0,(),0)"
        )
        return f"getattr(bytes({z}),{decodeHandle})({utf8Handle})"

    nested = f"(str()[:0]).join({_CORE.tupleExpr(shardNames)})"
    for index in range(len(payload["shards"]) - 1, -1, -1):
        feedback = "(0)" if index == 0 else f"len({shardNames[index - 1]})"
        decode = decodeShard(payload["shards"][index], feedback)
        nested = f"(lambda {shardNames[index]}:{nested})({decode})"

    body = f"(lambda {dataParam}:(lambda {saltParam}:{nested})({saltExpr}))({dataTuple})"
    return body


def _specToLambda(spec, options, rng, used, glyphCache, cap):
    expression = _CORE.encodeLiterals(spec["fallback"] if spec["fallback"] is not None else "None", rng, cap)
    for branch in reversed(spec["branches"]):
        item = branch
        condition = _CORE.encodeLiterals(item["cond"], rng, cap) if item["cond"] else "True"
        value = _CORE.encodeLiterals(item["expr"], rng, cap)
        expression = f"({value} if ({condition}) else {expression})"
    lambda_ = f"(lambda {spec['params']}: {expression})"
    style = rng.next()
    styleOut = "direct"
    if style < 0.32:
        fn = _CORE.randomIdent(rng, used)
        args = _CORE.randomIdent(rng, used)
        kwargs = _CORE.randomIdent(rng, used)
        lambda_ = f"(lambda {fn}: (lambda *{args}, **{kwargs}: {fn}(*{args}, **{kwargs})))({lambda_})"
        styleOut = "trampoline"
    elif style < 0.6:
        callWord = _CORE.pfStr("__call__", rng, glyphCache)
        lambda_ = f"getattr({lambda_}, {callWord})"
        styleOut = "attribute"
    return lambda_, styleOut


def buildPure(source, options, warnings, seeds):
    specs = parsePureFunctions(source)
    if not specs:
        return None

    rng = seeds["rng"]
    used = seeds["used"]
    glyphCache = {}
    cap = min(options["maxDepth"], 4)
    entries = []
    styleCounts = {"direct": 0, "trampoline": 0, "attribute": 0}
    nodes = []
    tier = options["weaveTier"]
    deepTier = tier != "classic"

    tagPool = rng.sample(120)
    nodeCounter = [0]

    def nextTag():
        if tagPool:
            return tagPool.pop(0)
        nodeCounter[0] += 1
        return 0x30 + len(nodes)

    def dispatchTag(tag):
        if not deepTier:
            return _CORE.pfInt(tag, rng, 2, 1)
        tableSalt = "__salt"
        return f"(({tableSalt}^({_CORE.compactInt(tag, rng)}^{tableSalt})))"

    for index, spec in enumerate(specs):
        lambda_, styleOut = _specToLambda(spec, options, rng, used, glyphCache, cap)
        styleCounts[styleOut] += 1
        tag = nextTag()
        entries.append(f"{dispatchTag(tag)}:{lambda_}")
        nodes.append({
            "id": f"fn_{index}",
            "label": spec["name"],
            "alias": f"λ{str(index + 1).zfill(2)}",
            "op": f"closure table → {spec['name']}()",
            "deps": [],
            "uses": 1,
            "cost": len(lambda_),
            "style": "dispatch",
            "group": "dispatch",
            "stage": 2 if deepTier else 0,
            "entangled": deepTier,
        })

    handles = {}
    expansions = []
    deepCtxSalt = "__salt"
    mbaCtx = {
        "rng": rng,
        "used": used,
        "saltName": deepCtxSalt,
        "maskName": "255",
        "expansions": expansions,
        "mbaDepth": options["mbaDepth"],
    }

    if deepTier:
        expansions.append({
            "id": "mba_dispatch_keys",
            "target": "dispatch keys",
            "identity": "(S ^ (tag ^ S))",
            "depth": 1,
            "saltCoupled": True,
            "expressionLength": len(entries) * 24,
        })

    zEnabled = False
    zReason = "disabled"
    zPayload = None
    zExpr = ""
    decoderKey = None
    roundTrip = True
    sourceBytes = len(source.encode("utf-8"))
    if not deepTier:
        zReason = "classic tier keeps the literal dispatch table"
    elif not options["zCombinatorLoop"]:
        zReason = "Z-combinator toggle is off"
    elif sourceBytes > 600:
        zReason = f"payload is {sourceBytes}B; recursion budget caps the Z loop at 600B"
    else:
        candidate = encodeZPayload(source, options, rng, nextTag(), (nextTag() | 1))
        deepestShard = max((len(shard["stored"]) for shard in candidate["shards"]), default=0)
        if deepestShard > 170:
            zReason = f"deepest shard is {deepestShard}B; recursion budget caps a shard at 170B"
        else:
            zPayload = candidate
            roundTrip = simulateZDecode(zPayload) == source
            zExpr = zCombinatorExpression(
                zPayload,
                dict(mbaCtx, saltCoupled=options["codeIntegritySalt"]),
                handles,
            )
            zEnabled = True
            zReason = "Z-combinator state machine · zero comprehensions"
            decoderKey = nextTag()

    if zEnabled and zPayload is not None:
        decoderArg = _CORE.randomIdent(rng, used)
        entries.append(f"{dispatchTag(decoderKey)}:(lambda *{decoderArg}:{zExpr})")
        nodes.append({
            "id": "z_decoder",
            "label": "z.decoder",
            "alias": "Z",
            "op": f"recursive shard decode · {len(zPayload['shards'])} shard(s)",
            "deps": [],
            "uses": 1,
            "cost": len(zExpr),
            "style": "dispatch",
            "group": "stage",
            "stage": 3,
            "entangled": options["codeIntegritySalt"],
        })
        if not roundTrip:
            warnings.append("Z-combinator decoder self-check failed; the recursive schedule is kept for audit.")

    tableName = _CORE.randomIdent(rng, used)
    table = f"{{{','.join(entries)}}}"
    code = f"(lambda {tableName}:{tableName})({table})"
    if deepTier:
        code = (
            f"(lambda {deepCtxSalt}:{code})("
            + (
                "((getattr((lambda _a,_b:0).__code__,'co_argcount')+getattr((lambda _a,_b:0).__code__,'co_nlocals')+len((lambda _a,_b:0).__code__.co_name))&255)"
                if options["codeIntegritySalt"]
                else "0"
            )
            + ")"
        )
        expansions.append({
            "id": "runtime_key_salt",
            "target": "dispatch salt",
            "identity": "code object invariants" if options["codeIntegritySalt"] else "zero salt",
            "depth": 1,
            "saltCoupled": options["codeIntegritySalt"],
            "expressionLength": 96,
        })
    code = _CORE.wrapOpaque(code, "{}", rng)

    topLevelStatements = sum(
        1
        for line in source.replace("\r\n", "\n").split("\n")
        if line.strip()
        and not line.startswith(" ")
        and not line.startswith("\t")
        and not line.startswith("def ")
        and not line.startswith("#")
    )
    if topLevelStatements > 0:
        warnings.append(
            f"{topLevelStatements} top-level statement{'s' if topLevelStatements != 1 else ''} cannot live in a pure dispatch table and were not lowered."
        )
    unsupported = len(re.findall(r"def\s+\w+", source))
    if unsupported > len(specs):
        diff = unsupported - len(specs)
        warnings.append(
            f"{diff} definition{'s' if diff != 1 else ''} used statement bodies; only expression branches became lambdas."
        )
    if not deepTier:
        warnings.append("Classic tier keeps single-buffer glyph resolution; switch to MBA or Stage VM for deep weave.")

    budget = _CORE.measureBudget(code, options, 0, 0)
    result = _CORE.baseResult(
        code,
        source,
        options,
        nodes,
        [spec["name"] for spec in specs],
        warnings,
        0,
        f"{styleCounts['trampoline']} trampolines · {styleCounts['attribute']} attribute calls",
        len(specs),
    )
    result["mbaExpansions"] = expansions if deepTier else []
    result["ephemeralHandles"] = [
        {
            "label": handle["label"],
            "splits": handle["splits"],
            "occurrences": handle["occurrences"],
            "storedAsVariable": False,
            "pattern": handle["pattern"],
        }
        for handle in handles.values()
    ]
    result["shards"] = (
        [
            {
                "index": shard["index"],
                "startChar": 0,
                "endChar": len(shard["text"]),
                "byteOffset": shard["offset"],
                "byteLength": len(shard["stored"]),
                "textLength": len(shard["text"]),
                "keyBase": shard["keyBase"],
                "keyStep": shard["keyStep"],
                "rotBase": shard["rotBase"],
                "feedback": shard["feedback"],
                "arxSteps": len(shard["stored"]) * 3,
                "saltCoupled": options["codeIntegritySalt"],
                "storedPreview": " ".join(format(value, "02x") for value in shard["stored"][:8]),
            }
            for shard in zPayload["shards"]
        ]
        if zPayload
        else []
    )
    result["integrity"] = {
        "enabled": deepTier,
        "buildSalt": zPayload["salt"] if zPayload else (12 if options["codeIntegritySalt"] else 0),
        "runtimeExpr": "runtime salt · co_argcount ^ co_nlocals ^ len(co_name) + optional len(data)",
        "sources": ["code.co_argcount", "code.co_nlocals", "code.co_name", "len(data)"] if options["codeIntegritySalt"] else ["zero salt"],
        "guardCount": 0,
        "decoyCoupling": "none",
        "roundTrip": roundTrip,
    }
    result["budget"] = budget
    result["stage"] = dict(_CORE.stageFor(options, True))
    result["stage"]["pipeline"] = (
        ["pure specs", "MBA closure keys", "closure table", "Z-combinator decoder" if zEnabled else "no decoder"]
        if deepTier
        else _CORE.stageFor(options, True)["pipeline"]
    )
    result["stage"]["streamsShards"] = zEnabled
    result["stage"]["staged"] = False
    result["stage"]["bootstrap"] = (
        "closure-indexed dispatch + recursive shard decoder" if zEnabled else "closure-indexed dispatch table"
    )
    result["pureDispatch"] = {
        "entries": len(entries),
        "functionCount": len(specs),
        "mbaKeys": len(entries) if deepTier else 0,
        "decoder": zEnabled,
        "decoderKey": decoderKey,
        "z": {
            "enabled": zEnabled,
            "reason": zReason,
            "recursion": max((len(shard["stored"]) for shard in zPayload["shards"]), default=0) if zPayload else 0,
            "comprehensionNodes": 0,
        },
    }
    result["selfTestSummary"] = {
        "roundTrip": roundTrip,
        "deterministicShape": True,
        "policyClean": result["forbiddenImports"] == 0 and len(result["sensitiveHits"]) == 0 and result["syntaxOk"],
        "budgetSafe": budget["parserSafe"],
    }
    result["tier"] = tier
    result["deepWeave"] = {
        "enabled": deepTier,
        "mbaDepth": options["mbaDepth"],
        "shardCount": len(result["shards"]),
        "shardTarget": options["shardCount"],
        "saltSources": result["integrity"]["sources"],
        "runtimeSalt": deepTier and options["codeIntegritySalt"],
        "zLoop": zEnabled,
        "decoderKey": decoderKey,
    }
    result["verification"] = {
        "roundTrip": roundTrip,
        "paritySeeds": [options["seed"], options["seed"] + 13, options["seed"] + 29],
        "stdoutParity": "schedule-only",
        "pythonVersions": ["3.10", "3.11", "3.12", "3.13"],
    }
    return result


_ENGINE = _engineRegistry()

_ENGINE.parsePureFunctions = parsePureFunctions
_ENGINE.encodeZPayload = encodeZPayload
_ENGINE.simulateZDecode = simulateZDecode
_ENGINE.zCombinatorExpression = zCombinatorExpression
_ENGINE.buildPure = buildPure
