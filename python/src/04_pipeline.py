"""Pipeline lowering: pure-lambda DAG (classic) and deep-weave (MBA shards) builders.

Raw source — NEVER served raw; the build pipeline obfuscates it into an
obfuscated single-expression artifact that is executed inside the iframe's
Pyodide runtime (see loader.js).

Registers on window.__VXL_ENGINE__:
  - encodeShardPayload / simulateShardDecode
  - lowerDeepGraph
  - buildDag   (classic single-buffer DAG lowering)
  - buildDeep  (deep-weave MBA/shard lowering)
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


def encodeShardPayload(source, options, rng, key0, step):
    chars = list(source)
    requested = max(1, min(4, options["shardCount"]))
    effective = 1 if len(chars) == 0 else max(1, min(requested, -(-len(chars) // 2)))
    chunks = _CORE.splitChars(chars, effective)
    encodedChunks = []
    totalBytes = 0
    for chunk in chunks:
        encoded_ = "".join(chunk).encode("utf-8")
        encodedChunks.append(encoded_)
        totalBytes += len(encoded_)
    salt = (totalBytes + 2 + 2 + 8) & 0xFF if options["codeIntegritySalt"] else totalBytes & 0xFF

    shards = []
    data = []
    offset = 0
    feedback = 0
    charCursor = 0
    for index, chunkBytes in enumerate(encodedChunks):
        keyBase = (key0 + index * step + salt) & 0xFF
        keyStep = (step + index * 7 + 1) | 1
        rotBase = rng.int(0, 6)
        stored = []
        for position, byte in enumerate(chunkBytes):
            rotate = ((position + rotBase + (salt >> 3)) % 7) + 1
            key = (keyBase + feedback * 13 + position * keyStep) & 0xFF
            stored.append(_CORE.rotl8(byte ^ key, rotate))
        textLength = len(chunks[index])
        shards.append({
            "index": index,
            "startChar": charCursor,
            "endChar": charCursor + textLength,
            "text": "".join(chunks[index]),
            "bytes": list(chunkBytes),
            "stored": stored,
            "textLength": textLength,
            "keyBase": keyBase,
            "keyStep": keyStep,
            "rotBase": rotBase,
            "feedback": feedback,
            "offset": offset,
        })
        data.extend(stored)
        offset += len(chunkBytes)
        charCursor += textLength
        feedback = textLength

    return {
        "shards": shards,
        "data": data,
        "requested": requested,
        "effective": len(shards),
        "totalBytes": totalBytes,
        "salt": salt,
        "key0": key0,
        "step": step,
    }


def simulateShardDecode(payload):
    previous = ""
    output = ""
    try:
        for shard in payload["shards"]:
            bytes_ = []
            feedback = len(previous)
            for position in range(len(shard["stored"])):
                rotate = ((position + shard["rotBase"] + (payload["salt"] >> 3)) % 7) + 1
                rotated = shard["stored"][position]
                raw = ((rotated >> rotate) | (rotated << (8 - rotate))) & 0xFF
                key = (shard["keyBase"] + feedback * 13 + position * shard["keyStep"]) & 0xFF
                bytes_.append(raw ^ key)
            previous = bytes(bytes_).decode("utf-8")
            output += previous
    except Exception:
        return ""
    return output if output == "".join(shard["text"] for shard in payload["shards"]) else ""


def lowerDeepGraph(rawNodes, names, body, options, rng, used):
    stream = [node["expr"] for node in rawNodes]
    uses = {}
    for node in rawNodes:
        name = names[node["id"]]
        count = sum(
            _CORE.countOccurrences(expression, name)
            for expression in [body] + stream
        )
        uses[node["id"]] = count

    decisions = {}
    inlineThreshold = options["inlineBudget"] * 80 + 60

    def lower(order, tail):
        if not order:
            return tail
        current = order[0]
        rest = order[1:]
        node = next((item for item in rawNodes if item["id"] == current), None)
        if not node:
            return tail
        expr = node["expr"]
        currentUses = uses.get(current) or 1
        nextId = rest[0] if rest else None
        nextNode = next((item for item in rawNodes if item["id"] == nextId), None) if nextId else None
        pairOk = bool(nextNode) and current not in nextNode.get("deps", [])
        roll = rng.next()

        if currentUses == 1 and len(expr) <= inlineThreshold and roll < 0.14:
            decisions[current] = "inline"
            lowered = lower(rest, tail)
            token = re.compile(r"\b" + re.escape(names[current]) + r"\b")
            return token.sub(lambda m: expr, lowered)

        if pairOk and nextId and nextNode and roll < 0.32:
            secondExpr = nextNode["expr"]
            inner = lower(order[2:], tail)
            box = _CORE.randomIdent(rng, used)
            if rng.chance(0.5):
                pairs = [
                    {"id": current, "expr": expr},
                    {"id": nextId, "expr": secondExpr},
                ]
                rng.shuffle(pairs)
                leftIndex = next(i for i, p in enumerate(pairs) if p["id"] == current)
                rightIndex = next(i for i, p in enumerate(pairs) if p["id"] == nextId)
                decisions[current] = "tuple pack"
                decisions[nextId] = "tuple pack"
                return (
                    f"(lambda {box}:"
                    f"(lambda {names[current]},{names[nextId]}:{inner})"
                    f"({box}[{_CORE.pfInt(leftIndex, rng, 2, 1)}],{box}[{_CORE.pfInt(rightIndex, rng, 2, 1)}]))"
                    f"(({pairs[0]['expr']},{pairs[1]['expr']}))"
                )
            tags = rng.sample(2)
            tagA = _CORE.pfInt(tags[0], rng, 2, 1)
            tagB = _CORE.pfInt(tags[1], rng, 2, 1)
            decisions[current] = "dict pack"
            decisions[nextId] = "dict pack"
            return (
                f"(lambda {box}:"
                f"(lambda {names[current]},{names[nextId]}:{inner})"
                f"({box}[{tagA}],{box}[{tagB}]))"
                f"({{{tagA}:{expr},{tagB}:{secondExpr}}})"
            )

        decisions[current] = "lambda bind"
        return f"(lambda {names[current]}:{lower(rest, tail)})({expr})"

    topo = _CORE.topoRandom(
        [{"id": node["id"], "deps": node["deps"]} for node in rawNodes],
        rng,
    )
    code = lower(topo, body)

    deepLabels = {
        "data": "cipher bytes",
        "salt": "runtime salt",
        "oct": "mask · 255",
        "guard": "entangled guard",
        "key0": "key.seed",
        "step": "key.stride",
        "layout": "layout map",
        "ns": "namespace",
        "bi": "builtins",
        "fn": "executor",
        "cmp": "compiler",
        "loader": "stage-1 loader",
        "stream": "stream join",
        "z_decoder": "Z decoder",
    }
    nodeMap = {node["id"]: node for node in rawNodes}
    nodes = []
    for id_ in topo:
        node = nodeMap.get(id_)
        label = deepLabels.get(id_, re.sub(r"^shard_(\d+)$", r"shard \1", id_))
        nodes.append({
            "id": id_,
            "label": label,
            "alias": names.get(id_, ""),
            "op": node["op"] if node else "",
            "deps": node["deps"] if node else [],
            "uses": uses.get(id_) or 1,
            "cost": len(node["expr"]) if node else 0,
            "style": decisions.get(id_) or "lambda bind",
            "group": node["group"] if node else "warp",
            "stage": node.get("stage", 0) if node else 0,
            "entangled": node.get("entangled") if node else None,
        })
    inlineUsed = len([node for node in nodes if node["style"] == "inline"])
    return {"code": code, "topo": topo, "nodes": nodes, "inlineUsed": inlineUsed}


def _dagTuple(values, rng):
    if not values:
        return "()"
    if len(values) == 1:
        return f"({_CORE.compactInt(values[0], rng)},)"
    return f"({','.join(_CORE.compactInt(value, rng) for value in values)})"


def buildDag(source, options, warnings, rng, used):
    cap = min(options["maxDepth"], 5)
    sourceBytes = source.encode("utf-8")
    key0 = rng.int(17, 239)
    step = rng.int(3, 249) | 1
    perm = rng.shuffle(list(range(len(sourceBytes))))
    inverse = [0] * len(sourceBytes)
    stored = []
    for index, byte in enumerate(sourceBytes):
        mixed = byte ^ ((key0 + index * step) & 0xFF)
        stored.append(_CORE.rotl8(mixed, (index % 7) + 1))
    shuffled = [stored[position] for position in perm]
    for position, original in enumerate(perm):
        inverse[original] = position

    names = {
        "data": _CORE.randomIdent(rng, used),
        "inv": _CORE.randomIdent(rng, used),
        "oct": _CORE.randomIdent(rng, used),
        "key0": _CORE.randomIdent(rng, used),
        "step": _CORE.randomIdent(rng, used),
        "ns": _CORE.randomIdent(rng, used),
        "bi": _CORE.randomIdent(rng, used),
        "fn": _CORE.randomIdent(rng, used),
        "raw": _CORE.randomIdent(rng, used),
        "txt": _CORE.randomIdent(rng, used),
    }
    loopIndex = _CORE.randomIdent(rng, used)
    sliceIndex = _CORE.randomIdent(rng, used)
    rotateIndex = _CORE.randomIdent(rng, used)

    glyphCache = {}
    stringGet = _CORE.pfStr("get", rng, glyphCache)
    stringBuiltins = _CORE.pfStr("__builtins__", rng, glyphCache)
    stringExec = _CORE.pfStr("exec", rng, glyphCache)
    stringDecode = _CORE.pfStr("decode", rng, glyphCache)
    stringUtf8 = _CORE.pfStr("utf-8", rng, glyphCache)

    loopRoll = rng.next()
    loopStyle = "enumerate" if loopRoll < 0.34 else ("zip + range" if loopRoll < 0.67 else "range / len")
    slotExpression = f"{names['inv']}[{loopIndex}]" if loopStyle == "range / len" else sliceIndex
    if loopStyle == "enumerate":
        loopClause = f"for {loopIndex},{sliceIndex} in enumerate({names['inv']})"
    elif loopStyle == "zip + range":
        loopClause = f"for {loopIndex},{sliceIndex} in zip(range(len({names['inv']})),{names['inv']})"
    else:
        loopClause = f"for {loopIndex} in range(len({names['inv']}))"

    rawNodes = [
        {
            "id": "data",
            "deps": [],
            "expr": _dagTuple(shuffled, rng),
            "op": "compact permuted byte tuple",
            "group": "encode",
        },
        {
            "id": "inv",
            "deps": [],
            "expr": _dagTuple(inverse, rng),
            "op": "inverse index permutation",
            "group": "encode",
        },
        {
            "id": "oct",
            "deps": [],
            "expr": _CORE.pfInt(0xFF, rng, cap, 1),
            "op": "8-bit mask",
            "group": "encode",
        },
        {
            "id": "key0",
            "deps": [],
            "expr": _CORE.pfInt(key0, rng, cap, 1),
            "op": "sliding key seed",
            "group": "encode",
        },
        {
            "id": "step",
            "deps": [],
            "expr": _CORE.pfInt(step, rng, cap, 1),
            "op": "odd key stride",
            "group": "encode",
        },
        {
            "id": "ns",
            "deps": [],
            "expr": "globals()",
            "op": "exec namespace",
            "group": "resolve",
        },
        {
            "id": "bi",
            "deps": ["ns"],
            "expr": f"(getattr({names['ns']},{stringGet})({stringBuiltins}) if hasattr({names['ns']},{stringGet}) else getattr({names['ns']},{stringBuiltins}))",
            "op": "builtins · dict or module",
            "group": "resolve",
        },
        {
            "id": "fn",
            "deps": ["bi"],
            "expr": f"(getattr({names['bi']},{stringGet})({stringExec}) if hasattr({names['bi']},{stringGet}) else getattr({names['bi']},{stringExec}))",
            "op": "resolve executable handle",
            "group": "resolve",
        },
        {
            "id": "raw",
            "deps": ["data", "inv", "oct", "key0", "step"],
            "expr": "",
            "op": "unpermute · rotate · XOR",
            "group": "warp",
        },
        {
            "id": "txt",
            "deps": ["raw"],
            "expr": _CORE.wrapOpaque(
                f"getattr({names['raw']},{stringDecode})({stringUtf8})",
                _CORE.pfStr("", rng),
                rng,
            ),
            "op": "decode · always-true guard",
            "group": "emit",
        },
    ]

    rotate = f"(({loopIndex}%7)+1)"
    rotated = (
        f"((({names['data']}[{slotExpression}]>>{rotate})|"
        f"({names['data']}[{slotExpression}]<<(8-{rotate})))&{names['oct']})"
    )
    mixed = f"(({names['key0']}+{loopIndex}*{names['step']})&{names['oct']})"
    for node in rawNodes:
        if node["id"] == "raw":
            node["expr"] = f"bytes(({rotated}^{mixed}) {loopClause})"

    stream = [node["expr"] for node in rawNodes]
    uses = {}
    for node in rawNodes:
        name = names[node["id"]]
        uses[node["id"]] = sum(_CORE.countOccurrences(expression, name) for expression in stream)

    decisions = {}
    inlineThreshold = options["inlineBudget"] * 90 + 40

    def lower(order, tail):
        if not order:
            return tail
        current = order[0]
        rest = order[1:]
        currentNode = next((node for node in rawNodes if node["id"] == current), None)
        if not currentNode:
            return tail
        expr = currentNode["expr"]
        currentUses = uses.get(current) or 1

        pairCandidate = rest[0] if rest else None
        pairNode = next((node for node in rawNodes if node["id"] == pairCandidate), None) if pairCandidate else None
        pairOk = bool(pairNode) and current not in pairNode.get("deps", [])

        roll = rng.next()
        if currentUses == 1 and len(expr) <= inlineThreshold and roll < 0.18:
            decisions[current] = "inline"
            lowered = lower(rest, tail)
            token = re.compile(r"\b" + re.escape(names[current]) + r"\b")
            return token.sub(lambda m: expr, lowered)

        if pairOk and pairNode and roll < 0.38:
            box = _CORE.randomIdent(rng, used)
            inner = lower(order[2:], tail)
            secondExpr = pairNode["expr"]
            if rng.chance(0.5):
                tuplePairs = [
                    {"id": current, "expr": expr},
                    {"id": pairCandidate, "expr": secondExpr},
                ]
                rng.shuffle(tuplePairs)
                leftIndex = next(i for i, p in enumerate(tuplePairs) if p["id"] == current)
                rightIndex = next(i for i, p in enumerate(tuplePairs) if p["id"] == pairCandidate)
                decisions[current] = "tuple pack"
                decisions[pairCandidate] = "tuple pack"
                return (
                    f"(lambda {box}:"
                    f"(lambda {names[current]},{names[pairCandidate]}:{inner})"
                    f"({box}[{_CORE.pfInt(leftIndex, rng, 2, 1)}],{box}[{_CORE.pfInt(rightIndex, rng, 2, 1)}]))"
                    f"(({tuplePairs[0]['expr']},{tuplePairs[1]['expr']}))"
                )
            tags = rng.sample(2)
            encodedTagA = _CORE.pfInt(tags[0], rng, 2, 1)
            encodedTagB = _CORE.pfInt(tags[1], rng, 2, 1)
            decisions[current] = "dict pack"
            decisions[pairCandidate] = "dict pack"
            return (
                f"(lambda {box}:"
                f"(lambda {names[current]},{names[pairCandidate]}:{inner})"
                f"({box}[{encodedTagA}],{box}[{encodedTagB}]))"
                f"({{{encodedTagA}:{expr},{encodedTagB}:{secondExpr}}})"
            )

        decisions[current] = "lambda bind"
        return f"(lambda {names[current]}:{lower(rest, tail)})({expr})"

    callStyleSeed = rng.next()
    if callStyleSeed < 0.36:
        callStyle = "direct call"
        invoke = f"{names['fn']}({names['txt']},{names['ns']})"
    elif callStyleSeed < 0.7:
        trampoline = _CORE.randomIdent(rng, used)
        argument = _CORE.randomIdent(rng, used)
        callStyle = "lambda trampoline"
        invoke = f"(lambda {trampoline},{argument}:{trampoline}({argument},{names['ns']}))({names['fn']},{names['txt']})"
    else:
        callStyle = "attribute call"
        invoke = f"getattr({names['fn']},{_CORE.pfStr('__call__', rng, glyphCache)})({names['txt']},{names['ns']})"

    body = f"({invoke},{names['ns']})[{_CORE.pfInt(1, rng, 2, 1)}]"
    if rng.chance(0.5):
        body = _CORE.wrapOpaque(body, "{}", rng)

    topo = _CORE.topoRandom(rawNodes, rng)
    code = lower(topo, body)

    nodeMap = {node["id"]: node for node in rawNodes}
    labels = {
        "data": "data",
        "inv": "inverse",
        "oct": "mask",
        "key0": "key.seed",
        "step": "key.step",
        "ns": "namespace",
        "bi": "builtins",
        "fn": "executor",
        "raw": "byte.raw",
        "txt": "text",
    }
    nodes = []
    for id_ in topo:
        node = nodeMap.get(id_)
        nodes.append({
            "id": id_,
            "label": labels.get(id_, id_),
            "alias": names[id_],
            "op": node["op"] if node else "",
            "deps": node["deps"] if node else [],
            "uses": uses.get(id_) or 1,
            "cost": len(node["expr"]) if node else 0,
            "style": decisions.get(id_) or "lambda bind",
            "group": node["group"] if node else "warp",
        })

    if len(sourceBytes) == 0:
        warnings.append("The payload is empty; the woven expression resolves an empty namespace.")
    if len(sourceBytes) > 24000:
        warnings.append("Very large payload: the expression stays valid but parse cost will climb.")

    return _CORE.baseResult(
        code,
        source,
        options,
        nodes,
        topo,
        warnings,
        len(sourceBytes),
        callStyle,
        0,
        loopStyle,
    )


def buildDeep(source, options, warnings, rng, used):
    key0 = rng.int(17, 239)
    step = rng.int(3, 249) | 1
    payload = encodeShardPayload(source, options, rng, key0, step)
    tier = options["weaveTier"]
    dataName = _CORE.randomIdent(rng, used)
    layoutName = _CORE.randomIdent(rng, used)
    saltName = _CORE.randomIdent(rng, used)
    octName = _CORE.randomIdent(rng, used)
    guardName = _CORE.randomIdent(rng, used)
    key0Name = _CORE.randomIdent(rng, used)
    stepName = _CORE.randomIdent(rng, used)
    nsName = _CORE.randomIdent(rng, used)
    biName = _CORE.randomIdent(rng, used)
    fnName = _CORE.randomIdent(rng, used)
    cmpName = _CORE.randomIdent(rng, used)
    loaderName = _CORE.randomIdent(rng, used)
    shardNames = [_CORE.randomIdent(rng, used) for _ in payload["shards"]]

    handles = {}
    expansions = []
    ctx = {
        "rng": rng,
        "used": used,
        "saltName": saltName,
        "maskName": octName,
        "expansions": expansions,
        "mbaDepth": options["mbaDepth"],
    }
    names = {
        "data": dataName,
        "layout": layoutName,
        "salt": saltName,
        "oct": octName,
        "guard": guardName,
        "key0": key0Name,
        "step": stepName,
        "ns": nsName,
        "bi": biName,
        "fn": fnName,
        "cmp": cmpName,
        "loader": loaderName,
    }
    for index, name in enumerate(shardNames):
        names[f"shard_{index}"] = name

    maskLiteral = _CORE.compactInt(0xFF, rng)
    codeSalt = options["codeIntegritySalt"]
    saltExpr = (
        f"(lambda _f:(((len({dataName})+getattr(_f,'__code__').co_argcount+getattr(_f,'__code__').co_nlocals+len(getattr(_f,'__code__').co_name))&{maskLiteral})))(lambda _a,_b:0)"
        if codeSalt
        else f"((len({dataName}))&{maskLiteral})"
    )

    octExpr = f"(({saltName}^{_CORE.compactInt(0xFF, rng)})^{saltName})"

    guardBase = f"((({octName}^{octName})+(len({dataName})^len({dataName})))+{_CORE.compactInt(1, rng)})"
    guardExpr = f"(lambda _x: (_x if (((_x|_x)-(_x^_x))==_x) else (_x-_x)))({guardBase})"

    key0Expr = _CORE.mbaValue(key0, ctx, "key0")
    stepExpr = _CORE.mbaValue(step, ctx, "step")

    layoutValues = []
    for shard in payload["shards"]:
        offset = 0
        for prior in payload["shards"]:
            if prior["index"] >= shard["index"]:
                break
            offset += len(prior["stored"])
        layoutValues.append(_CORE.mbaValue(offset, ctx, f"offset[{shard['index']}]"))
        layoutValues.append(_CORE.mbaValue(len(shard["stored"]), ctx, f"length[{shard['index']}]"))
    layoutExpr = _CORE.tupleExpr(layoutValues)

    rawNodes = [
        {
            "id": "data",
            "deps": [],
            "expr": _CORE.tupleExpr([_CORE.compactInt(value, rng) for value in payload["data"]]),
            "op": f"{payload['effective']} shards · ARX ciphertext",
            "group": "encode",
            "stage": 0,
        },
        {
            "id": "salt",
            "deps": ["data"],
            "expr": saltExpr,
            "op": "runtime salt · code object + byte length" if codeSalt else "runtime salt · byte length only",
            "group": "kdf",
            "stage": 2,
            "entangled": True,
        },
        {
            "id": "oct",
            "deps": ["salt"],
            "expr": octExpr,
            "op": "8-bit mask · salt-coupled",
            "group": "kdf",
            "stage": 2,
            "entangled": True,
        },
        {
            "id": "guard",
            "deps": ["data", "salt", "oct"],
            "expr": guardExpr,
            "op": "entangled invariant · feeds key multiplier",
            "group": "guard",
            "stage": 2,
            "entangled": True,
        },
        {
            "id": "key0",
            "deps": ["salt", "oct"],
            "expr": key0Expr,
            "op": "key seed · MBA coupled",
            "group": "kdf",
            "stage": 2,
            "entangled": True,
        },
        {
            "id": "step",
            "deps": ["salt", "oct"],
            "expr": stepExpr,
            "op": "key stride · MBA coupled",
            "group": "kdf",
            "stage": 2,
            "entangled": True,
        },
        {
            "id": "layout",
            "deps": ["salt", "oct", "guard"],
            "expr": layoutExpr,
            "op": "offset / length pairs · MBA",
            "group": "kdf",
            "stage": 2,
            "entangled": True,
        },
        {
            "id": "ns",
            "deps": [],
            "expr": "globals()",
            "op": "exec namespace",
            "group": "resolve",
            "stage": 2,
        },
        {
            "id": "bi",
            "deps": ["ns", "salt"],
            "expr": (
                f"(lambda _h:(getattr({nsName},'get')(_h) if hasattr({nsName},'get') else getattr({nsName},_h)))"
                f"({_CORE.ephemeralHandle('__builtins__', ctx, 'builtins', handles)})"
            ),
            "op": "builtins · dict or module · split handle",
            "group": "resolve",
            "stage": 2,
        },
        {
            "id": "fn",
            "deps": ["bi", "salt"],
            "expr": (
                f"(lambda _h:(getattr({biName},'get')(_h) if hasattr({biName},'get') else getattr({biName},_h)))"
                f"({_CORE.ephemeralHandle('exec', ctx, 'exec', handles)})"
            ),
            "op": "exec callable · ephemeral handle",
            "group": "resolve",
            "stage": 2,
        },
        {
            "id": "cmp",
            "deps": ["bi", "salt"],
            "expr": (
                f"(lambda _h:(getattr({biName},'get')(_h) if hasattr({biName},'get') else getattr({biName},_h)))"
                f"({_CORE.ephemeralHandle('compile', ctx, 'compile', handles)})"
            ),
            "op": "compile callable · ephemeral handle",
            "group": "resolve",
            "stage": 2,
        },
    ]

    guardCount = 1
    comprehensionCount = len(payload["shards"])

    for index, shard in enumerate(payload["shards"]):
        decodeHandle = _CORE.ephemeralHandle("decode", ctx, "decode", handles)
        utf8Handle = _CORE.ephemeralHandle("utf-8", ctx, "utf-8", handles)
        feedbackExpr = f"({_CORE.compactInt(0, rng)})" if index == 0 else f"len({shardNames[index - 1]})"
        keyBaseRuntime = (
            f"((({key0Name}+{_CORE.compactInt(index * step, rng)}+{saltName})*{guardName})"
            f"+{feedbackExpr}*{_CORE.compactInt(13, rng)})"
        )
        keyStepRuntime = f"(({stepName}+{_CORE.compactInt(index * 7 + 1, rng)})|{_CORE.compactInt(1, rng)})"
        rotRuntime = f"({_CORE.mbaValue(shard['rotBase'], ctx, f'rot[{index}]')}+({saltName}>>3))"
        offParam = _CORE.deepIdent(ctx)
        lenParam = _CORE.deepIdent(ctx)
        keyParam = _CORE.deepIdent(ctx)
        strideParam = _CORE.deepIdent(ctx)
        rotParam = _CORE.deepIdent(ctx)
        loopParam = _CORE.deepIdent(ctx)
        rotateExpr = f"((({loopParam}+{rotParam})%7)+1)"
        cipher = (
            f"((({dataName}[{offParam}+{loopParam}]>>{rotateExpr})|"
            f"({dataName}[{offParam}+{loopParam}]<<(8-{rotateExpr})))&{octName})"
            f"^((({keyParam}+{loopParam}*{strideParam})&{octName}))"
        )
        shardText = (
            f"(lambda {offParam},{lenParam},{keyParam},{strideParam},{rotParam}:"
            f"getattr(bytes(({cipher}) for {loopParam} in range({lenParam})),{decodeHandle})({utf8Handle}))"
            f"({layoutName}[{2 * index}],{layoutName}[{2 * index + 1}],"
            f"{keyBaseRuntime},{keyStepRuntime},{rotRuntime})"
        )
        guarded = _CORE.wrapOpaque(shardText, "(str()[:0])", rng)
        if guarded != shardText:
            guardCount += 1
        rawNodes.append({
            "id": f"shard_{index}",
            "deps": [
                "data",
                "layout",
                "salt",
                "oct",
                "guard",
                "key0",
                "step",
                *([f"shard_{index - 1}"] if index > 0 else []),
            ],
            "expr": guarded,
            "op": f"stage-2 shard {index} · {len(shard['stored'])}B · ARX",
            "group": "stage",
            "stage": 3,
            "entangled": True,
        })

    parts = _CORE.tupleExpr(shardNames)
    modeHandle = _CORE.ephemeralHandle("exec", ctx, "mode", handles)

    if tier == "multi-stage-vm":
        pin = _CORE.pfInt(1, rng, 2, 1)
        rawNodes.append({
            "id": "loader",
            "deps": ["ns", "cmp", "fn", "salt", "oct"],
            "expr": (
                f"((lambda _ns,_c,_e:(lambda _mode:(lambda _parts:"
                f"(_e(_c((str()[:0]).join(_parts),'<loom>',_mode),_ns),_ns)[{pin}]))"
                f"({modeHandle}))({nsName},{cmpName},{fnName}))"
            ),
            "op": "stage-1 loader · ephemeral compile/exec",
            "group": "loader",
            "stage": 4,
            "entangled": True,
        })
        body = f"{loaderName}({parts})"
    else:
        pin = _CORE.pfInt(1, rng, 2, 1)
        names["stream"] = _CORE.randomIdent(rng, used)
        rawNodes.append({
            "id": "stream",
            "deps": ["data", "layout", "salt", "oct", "guard", "key0", "step", *[f"shard_{i}" for i in range(len(payload["shards"]))]],
            "expr": f"(str()[:0]).join({parts})",
            "op": "assemble shard strings",
            "group": "emit",
            "stage": 4,
        })
        body = (
            f"(lambda _ns:({fnName}({cmpName}({names['stream']},'<loom>',{modeHandle}),_ns),_ns)[{pin}])({nsName})"
        )

    bodyWrapped = (
        f"({body} if (({saltName}^{saltName})==(({_CORE.compactInt(0, rng)}))) else ({{}}))"
        if rng.chance(0.4)
        else body
    )
    if bodyWrapped != body:
        guardCount += 1

    lowered = lowerDeepGraph(rawNodes, names, bodyWrapped, options, rng, used)
    roundTrip = simulateShardDecode(payload) == source
    if not roundTrip:
        warnings.append("Shard schedule self-check failed; the deterministic schedule was retained for audit.")
    if payload["effective"] < payload["requested"]:
        warnings.append(f"Shard count {payload['requested']} exceeds the payload budget; {payload['effective']} shard(s) were woven.")

    budget = _CORE.measureBudget(lowered["code"], options, guardCount, comprehensionCount)
    if not budget["parserSafe"]:
        warnings.append("The expression exceeds a conservative parser/stack budget; reduce shards or MBA depth.")

    handleList = [
        {
            "label": handle["label"],
            "splits": handle["splits"],
            "occurrences": handle["occurrences"],
            "storedAsVariable": False,
            "pattern": handle["pattern"],
        }
        for handle in handles.values()
    ]

    result = _CORE.baseResult(
        lowered["code"],
        source,
        options,
        lowered["nodes"],
        lowered["topo"],
        warnings,
        payload["totalBytes"],
        "staged loader · split handles" if tier == "multi-stage-vm" else "streamed shards · split handles",
        0,
        f"shard range × {payload['effective']}",
    )
    result["stats"]["inlineUsed"] = lowered["inlineUsed"]
    result["mbaExpansions"] = expansions
    result["shards"] = [
        {
            "index": shard["index"],
            "startChar": shard["startChar"],
            "endChar": shard["endChar"],
            "byteOffset": shard["offset"],
            "byteLength": len(shard["stored"]),
            "textLength": shard["textLength"],
            "keyBase": shard["keyBase"],
            "keyStep": shard["keyStep"],
            "rotBase": shard["rotBase"],
            "feedback": shard["feedback"],
            "arxSteps": len(shard["stored"]) * 3,
            "saltCoupled": True,
            "storedPreview": " ".join(format(value, "02x") for value in shard["stored"][:8]),
        }
        for shard in payload["shards"]
    ]
    result["integrity"] = {
        "enabled": True,
        "buildSalt": payload["salt"],
        "runtimeExpr": saltExpr,
        "sources": ["len(data)", "code.co_argcount", "code.co_nlocals", "code.co_name", "oct"] if codeSalt else ["len(data)", "oct"],
        "guardCount": guardCount,
        "decoyCoupling": "key-multiplier",
        "roundTrip": roundTrip,
    }
    result["budget"] = budget
    result["ephemeralHandles"] = handleList
    result["stage"] = {
        "tier": tier,
        "pipeline": ["data", "salt + guard", "layout", "stage-2 shards", "stage-1 loader", "exec"] if tier == "multi-stage-vm" else ["data", "salt + guard", "layout", "stage-2 shards", "assemble", "exec"],
        "staged": tier == "multi-stage-vm",
        "streamsShards": True,
        "bootstrap": "stage-1 loader decodes shards directly at the compile call site" if tier == "multi-stage-vm" else "shard decoders feed a single compile call",
    }
    result["selfTestSummary"] = {
        "roundTrip": roundTrip,
        "deterministicShape": True,
        "policyClean": result["forbiddenImports"] == 0 and len(result["sensitiveHits"]) == 0 and result["syntaxOk"],
        "budgetSafe": budget["parserSafe"],
    }
    result["tier"] = tier
    result["deepWeave"] = {
        "enabled": True,
        "mbaDepth": options["mbaDepth"],
        "shardCount": len(result["shards"]),
        "shardTarget": options["shardCount"],
        "saltSources": result["integrity"]["sources"],
        "runtimeSalt": True,
        "zLoop": False,
        "decoderKey": None,
    }
    result["verification"] = {
        "roundTrip": roundTrip,
        "paritySeeds": [options["seed"], options["seed"] + 13, options["seed"] + 29],
        "stdoutParity": "schedule-only",
        "pythonVersions": ["3.10", "3.11", "3.12", "3.13"],
    }
    return result


_ENGINE = _engineRegistry()

_ENGINE.encodeShardPayload = encodeShardPayload
_ENGINE.simulateShardDecode = simulateShardDecode
_ENGINE.lowerDeepGraph = lowerDeepGraph
_ENGINE.buildDag = buildDag
_ENGINE.buildDeep = buildDeep
