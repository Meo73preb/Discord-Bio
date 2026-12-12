"""Core VibeXloom engine core.

Raw source — NEVER served raw; the build pipeline obfuscates it into an
obfuscated single-expression artifact that is executed inside the iframe's
Pyodide runtime (see loader.js). Keep it small: the whole file is the raw
payload that gets obfuscated into a single single-expression payload.

Registers shared machinery on window.__VXL_ENGINE__ (attribute assignment):
  - deterministic RNG (faithful port of the JS engine's 32-bit rules)
  - hash, string/byte encoders, balanced/budget/scan helpers
  - options normalisation, formatting, signature
  - pure low-level encoders shared by the builders
"""
import js
import json
import math
import random
import re

U32 = 1 << 32
INT32_MAX = 0x80000000


def _u32(x):
    return x & 0xFFFFFFFF


def _i32(x):
    x = x & 0xFFFFFFFF
    return x - U32 if x >= INT32_MAX else x


def _imul(a, b):
    # Mirrors JS Math.imul (32-bit signed multiply, modulo 2^32).
    return _i32((a & 0xFFFFFFFF) * (b & 0xFFFFFFFF))


def countOccurrences(haystack, needle):
    if not needle:
        return 0
    count = 0
    index = haystack.find(needle)
    while index != -1:
        count += 1
        index = haystack.find(needle, index + len(needle))
    return count


def hashString(value):
    h = 2166136261
    for ch in value:
        h ^= ord(ch)
        h = _imul(h, 16777619)
    return _u32(h)


class Rng(object):
    """Deterministic PRNG — exact port of the JS engine's Rng."""

    def __init__(self, seed):
        seed = seed & 0xFFFFFFFF
        self.state = seed if seed != 0 else 0x9e3779b9

    def next(self):
        # JS: state = (state + 0x6d2b79f5) >>> 0
        self.state = (self.state + 0x6d2b79f5) & 0xFFFFFFFF
        t = self.state
        # t = Math.imul(t ^ (t >>> 15), t | 1) — all 32-bit unsigned bit patterns
        a = _u32(t ^ (t >> 15))
        b = _u32(t | 1)
        t = _u32(a * b)
        # t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        a = _u32(t ^ (t >> 7))
        b = _u32(t | 61)
        t = _u32(_u32(t ^ _u32(t + _u32(a * b))))
        return _u32(t ^ (t >> 14)) / 4294967296

    def int(self, min_, max_):
        if max_ <= min_:
            return min_
        return int(self.next() * (max_ - min_ + 1)) + min_

    def pick(self, items):
        return items[self.int(0, len(items) - 1)]

    def chance(self, probability):
        return self.next() < probability

    def shuffle(self, items):
        for i in range(len(items) - 1, 0, -1):
            j = self.int(0, i)
            items[i], items[j] = items[j], items[i]
        return items

    def sample(self, count):
        pool = list(range(0x20, 0x100))
        self.shuffle(pool)
        return pool[:count]


ONES = ("([]==[])", "(()==())", "(not [])", "(0==0)")
GLYPH_SOURCES = ("getattr", "globals", "hasattr", "bytes", "enumerate", "str")
HANDLE_SOURCES = ("getattr", "globals", "hasattr", "bytes", "enumerate", "str")
FORBIDDEN = (
    "import",
    "exec",
    "decode",
    "utf-8",
    "__call__",
    "__builtins__",
    "importlib",
)


def pfInt(n, rng, cap=3, depth=0):
    one = rng.pick(ONES)
    if n == 0:
        return f"({one}-{one})"
    if depth < cap and depth == 0 and n > 5 and rng.chance(0.2):
        delta = rng.int(1, min(n - 1, 21))
        if rng.chance(0.5):
            return f"({pfInt(n + delta, rng, cap, 1)}-{pfInt(delta, rng, cap, 1)})"
        return f"({pfInt(n - delta, rng, cap, 1)}+{pfInt(delta, rng, cap, 1)})"
    parts = []
    bit_start = int(math.floor(math.log2(max(1, n))))
    for bit in range(bit_start, -1, -1):
        if not ((n >> bit) & 1):
            continue
        if bit == 0:
            parts.append(one)
        elif bit == 1:
            parts.append(f"({one}+{one})")
        else:
            shift = str(bit) if depth >= cap else pfInt(bit, rng, cap, depth + 1)
            parts.append(f"({one}<<{shift})")
    return f"({'+'.join(parts) or one})"


def glyphFor(char, rng, cache):
    cached = cache.get(char)
    if cached:
        return cached
    glyph = ""
    for source in GLYPH_SOURCES:
        index = source.find(char)
        if index >= 0:
            glyph = f"{source}.__name__[{pfInt(index, rng, 2, 1)}]"
            break
    if not glyph:
        glyph = f"chr({pfInt(ord(char), rng, 3)})"
    cache[char] = glyph
    return glyph


def pfStr(value, rng, cache=None):
    if cache is None:
        cache = {}
    if not value:
        return f"(str()[:{pfInt(0, rng)}])"
    glyphs = [glyphFor(char, rng, cache) for char in value]
    return f"({'+'.join(glyphs)})"


def wrapOpaque(expr, decoy, rng):
    low = rng.int(11, 47)
    high = rng.int(2, 9)
    truth = f"({pfInt(max(low, high) + 2, rng, 2, 1)}>{pfInt(min(low, high), rng, 2, 1)})"
    if rng.chance(0.5):
        return f"({expr} if {truth} else {decoy})"
    return f"({decoy} if ({pfInt(high, rng, 2, 1)}>{pfInt(low, rng, 2, 1)}) else {expr})"


def compactInt(value, rng):
    roll = rng.next()
    if value == 0:
        if not rng.chance(0.4):
            return "(0)"
        zeroMask = rng.int(1, 120)
        return f"({zeroMask}^{zeroMask})"
    if roll < 0.22:
        return str(value)
    if roll < 0.68:
        left = rng.int(1, max(31, value + 23))
        return f"({left}^{_u32(left ^ value)})"
    if value >= 8 and roll < 0.84:
        shift = rng.int(2, min(6, int(math.log2(value))))
        base = 1 << shift
        if value >= base:
            return f"((1<<{shift})+{value - base})"
    return str(value)


def rotl8(value, amount):
    shift = ((amount % 8) + 8) % 8
    if shift == 0:
        return value & 0xff
    return ((value << shift) | (value >> (8 - shift))) & 0xff


def measureDepth(code):
    depth = 0
    max_ = 0
    for char in code:
        if char in ("(", "[", "{"):
            depth += 1
            if depth > max_:
                max_ = depth
        elif char in (")", "]", "}"):
            depth = max(0, depth - 1)
    return max(1, max_)


def balanced(code):
    stack = []
    pairs = {")": "(", "]": "[", "}": "{"}
    for char in code:
        if char in ("(", "[", "{"):
            stack.append(char)
        elif char in (")", "]", "}"):
            if not stack or stack.pop() != pairs[char]:
                return False
    return len(stack) == 0


def sensitiveScan(code):
    return [word for word in FORBIDDEN if word in code]


def _roundHalfUp(value):
    return math.floor(value + 0.5)


def parseEstimate(codeBytes, lambdaCount, seed):
    base = 0.28 + codeBytes / 2450 + lambdaCount * 0.008
    jitter = ((seed % 19) / 19) * 0.52
    return _roundHalfUp((base + jitter) * 10) / 10


def measureBudget(code, options, guardCount=0, comprehensionCount=0):
    bracketDepth = measureDepth(code)
    lambdaNesting = countOccurrences(code, "(lambda ")
    guardDepth = min(guardCount, options["maxDepth"] * 2 + 2)
    estStack = 16 + lambdaNesting * 4 + guardDepth * 3 + min(bracketDepth, 72)
    maxBracketDepth = 180
    maxEstStack = 1200
    notes = []
    if comprehensionCount > 0:
        notes.append(f"{comprehensionCount} comprehension/generator node(s)")
    if options["mode"] == "dag-exec":
        notes.append("single `eval` expression · no statement blocks")
    if bracketDepth > maxBracketDepth * 0.75:
        notes.append("bracket budget above 75%")
    if estStack > maxEstStack * 0.75:
        notes.append("stack estimate above 75%")
    return {
        "bracketDepth": bracketDepth,
        "guardDepth": guardDepth,
        "mbaDepth": options["mbaDepth"],
        "lambdaNesting": lambdaNesting,
        "estStack": estStack,
        "maxBracketDepth": maxBracketDepth,
        "maxEstStack": maxEstStack,
        "parserSafe": bracketDepth <= maxBracketDepth and estStack <= maxEstStack and len(code) <= 1100000,
        "comprehensionNodes": comprehensionCount,
        "notes": notes,
    }


def signatureFor(options, source):
    identity = json.dumps(
        [source, options["seed"], options["mode"], options["weaveTier"], options["maxDepth"], options["inlineBudget"], options["mbaDepth"], options["shardCount"], options["zCombinatorLoop"], options["codeIntegritySalt"]],
        separators=(",", ":"),
        ensure_ascii=False,
    )
    hash_ = hashString(identity)
    return "%s-%s" % (format(options["seed"], "03x"), format(hash_, "08x")[:8])


def emptyIntegrity():
    return {
        "enabled": False,
        "buildSalt": 0,
        "runtimeExpr": "",
        "sources": [],
        "guardCount": 0,
        "decoyCoupling": "none",
        "roundTrip": True,
    }


def stageFor(options, pure=False):
    if options["weaveTier"] == "classic":
        return {
            "tier": "classic",
            "pipeline": ["pure specs", "literal glyphs", "dispatch table"] if pure else ["encode", "resolve", "byte.raw", "emit"],
            "staged": False,
            "streamsShards": False,
            "bootstrap": "single-buffer dispatch" if pure else "single-buffer exec",
        }
    return {
        "tier": options["weaveTier"],
        "pipeline": ["pure specs", "mba keys", "closure table", "z decoder"] if pure else ["data", "salt", "guard", "layout", "shards", "loader", "exec"],
        "staged": options["weaveTier"] == "multi-stage-vm",
        "streamsShards": True,
        "bootstrap": "stage-1 loader → streamed stage-2 shards" if options["weaveTier"] == "multi-stage-vm" else "shard decoders → single compile call",
    }


def tupleExpr(values):
    if not values:
        return "()"
    if len(values) == 1:
        return f"({values[0]},)"
    return f"({','.join(values)})"


def splitChars(chars, count):
    if not chars:
        return [[]]
    total = len(chars)
    buckets = max(1, min(count, total))
    chunks = []
    cursor = 0
    for index in range(buckets):
        remaining = total - cursor
        left = buckets - index
        size = remaining // left
        if index == buckets - 1:
            size = remaining
        chunks.append(chars[cursor:cursor + max(1, size)])
        cursor += max(1, size)
        if cursor >= total:
            break
    return chunks


def literalValue(token):
    inner = token[1:-1]
    try:
        if token.startswith("'"):
            return json.loads('"' + inner.replace('"', '\\"') + '"')
        return json.loads(token)
    except Exception:
        return inner


STRING_LIT_RE = re.compile(r'''f"(?:\\.|[^"\\])*"|f'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+\b''')


def encodeLiterals(expression, rng, cap=2):
    def replace(match):
        token = match.group(0)
        if token.startswith("f"):
            return token
        if token.startswith('"') or token.startswith("'"):
            return pfStr(literalValue(token), rng)
        return pfInt(int(token), rng, cap, 1)

    return STRING_LIT_RE.sub(replace, expression)


def stripAnnotations(params):
    parts = []
    for param in params.split(","):
        name = param.strip().split("=")[0].split(":")[0].strip()
        if name:
            parts.append(name)
    return ", ".join(parts)


def randomIdent(rng, used):
    alphabet = "_Il01"
    for attempt in range(2000):
        name = rng.pick(["_", "I", "l"])
        length = rng.int(5, 9)
        for i in range(length):
            name += alphabet[rng.int(0, len(alphabet) - 1)]
        if name not in used:
            used.add(name)
            return name
    return f"_I{len(used)}l_{rng.int(100, 999)}"






def _jsRound(x):
    return math.floor(x + 0.5) if x >= 0 else math.ceil(x - 0.5)


def _clamp(value, low, high, default):
    try:
        if value is None:
            return default
        number = float(value)
        if math.isnan(number):
            return default
        return max(low, min(high, _jsRound(number)))
    except Exception:
        return default


def normalizeOptions(partial):
    incoming = partial if isinstance(partial, dict) else {}
    tier = incoming.get("weaveTier", "mba-entangled")
    if tier not in ("classic", "multi-stage-vm"):
        tier = "mba-entangled"
    return {
        "seed": _clamp(incoming.get("seed", 7), 0, 999999, 7),
        "maxDepth": _clamp(incoming.get("maxDepth", 4), 1, 8, 4),
        "inlineBudget": _clamp(incoming.get("inlineBudget", 6), 0, 12, 6),
        "mode": "pure-lambda" if incoming.get("mode") == "pure-lambda" else "dag-exec",
        "weaveTier": tier,
        "mbaDepth": _clamp(incoming.get("mbaDepth", 2), 0, 3, 2),
        "shardCount": _clamp(incoming.get("shardCount", 3), 1, 4, 3),
        "zCombinatorLoop": incoming.get("zCombinatorLoop", True) is not False,
        "codeIntegritySalt": incoming.get("codeIntegritySalt", True) is not False,
    }


def formatBytes(bytes_):
    if bytes_ < 1024:
        return f"{bytes_} B"
    if bytes_ < 1024 * 1024:
        return f"{bytes_ / 1024:.1f} KB"
    return f"{bytes_ / (1024 * 1024):.2f} MB"


def randomSeed():
    return int(random.random() * 999) + 1


# --- Registration ---


def _engineRegistry():
    try:
        engine = js.window.__VXL_ENGINE__
    except AttributeError:
        engine = js.Object()
        js.window.__VXL_ENGINE__ = engine
    return engine


_ENGINE = _engineRegistry()

_ENGINE.Rng = Rng
_ENGINE.hashString = hashString
_ENGINE.countOccurrences = countOccurrences
_ENGINE.measureDepth = measureDepth
_ENGINE.balanced = balanced
_ENGINE.sensitiveScan = sensitiveScan
_ENGINE.parseEstimate = parseEstimate
_ENGINE.measureBudget = measureBudget
_ENGINE.signatureFor = signatureFor
_ENGINE.stageFor = stageFor
_ENGINE.emptyIntegrity = emptyIntegrity
_ENGINE.normalizeOptions = normalizeOptions
_ENGINE.roundHalfUp = _roundHalfUp
_ENGINE.formatBytes = formatBytes
_ENGINE.randomSeed = randomSeed
_ENGINE.tupleExpr = tupleExpr
_ENGINE.splitChars = splitChars
_ENGINE.literalValue = literalValue
_ENGINE.encodeLiterals = encodeLiterals
_ENGINE.stripAnnotations = stripAnnotations
_ENGINE.randomIdent = randomIdent
_ENGINE.pfInt = pfInt
_ENGINE.pfStr = pfStr
_ENGINE.glyphFor = glyphFor
_ENGINE.wrapOpaque = wrapOpaque
_ENGINE.compactInt = compactInt
_ENGINE.rotl8 = rotl8
_ENGINE.ONES = ONES
_ENGINE.GLYPH_SOURCES = GLYPH_SOURCES
_ENGINE.HANDLE_SOURCES = HANDLE_SOURCES
_ENGINE.FORBIDDEN = FORBIDDEN
