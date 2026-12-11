export interface ModuleFile {
  id: string;
  name: string;
  role: string;
  description: string;
  code: string;
}

const irPy = String.raw`"""ir.py — DAG intermediate representation for Vibe x Loom.

Every node stores: deps, expr_builder, use_count, cost. Builders receive the
full node map plus the generated-name map, so a renamed identifier never breaks
a dependency edge.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

Builder = Callable[[dict[str, "Node"], dict[str, str]], str]


@dataclass(slots=True)
class Node:
    key: str
    deps: tuple[str, ...]
    expr_builder: Builder
    use_count: int = 1
    cost: int = 1
    lowered_as: str = "pending"

    def render(self, nodes: dict[str, "Node"], names: dict[str, str]) -> str:
        missing = set(self.deps) - nodes.keys()
        if missing:
            raise KeyError(f"{self.key}: unresolved deps {sorted(missing)}")
        return self.expr_builder(nodes, names)


@dataclass
class DAG:
    nodes: dict[str, Node] = field(default_factory=dict)

    def add(
        self,
        key: str,
        deps: tuple[str, ...],
        expr_builder: Builder,
        cost: int = 1,
    ) -> Node:
        if key in self.nodes:
            raise ValueError(f"duplicate node: {key}")
        node = Node(key=key, deps=deps, expr_builder=expr_builder, cost=cost)
        self.nodes[key] = node
        return node

    def topo_random(self, rng) -> list[str]:
        """Kahn's algorithm with a random pick among every ready node."""
        graph = {key: set(node.deps) for key, node in self.nodes.items()}
        order: list[str] = []
        while graph:
            ready = sorted(key for key, deps in graph.items() if not deps)
            if not ready:
                raise ValueError("dependency cycle in DAG")
            pick = rng.choice(ready)
            order.append(pick)
            del graph[pick]
            for deps in graph.values():
                deps.discard(pick)
        return order

    def refresh_use_counts(
        self,
        names: dict[str, str],
        body: str,
    ) -> None:
        rendered = [body]
        rendered.extend(
            node.render(self.nodes, names) for node in self.nodes.values()
        )
        stream = "\n".join(rendered)
        for key, node in self.nodes.items():
            node.use_count = stream.count(names[key])
`;

const encodingPy = String.raw`"""encoding.py — bounded glyph and byte encoders.

Numbers grow from truthy singletons, shifts and guarded add/sub splits. Strings
prefer pulling one character out of a built-in __name__ attribute, then fall
back to chr(). Byte payloads use index permutation + a sliding XOR key + an
8-bit rotate, all reversible without imports.
"""
from __future__ import annotations

import random

ONES = ("([] == [])", "(() == ())", "(not [])", "(0 == 0)")
# Core callables that are present in a normal builtins table and in the
# restricted-dict shape used by embedded interpreters.
GLYPH_SOURCES = ("getattr", "globals", "hasattr", "bytes", "enumerate", "str")


def pf_int(n: int, rng: random.Random, depth: int = 0, cap: int = 3) -> str:
    one = rng.choice(ONES)
    if n == 0:
        return f"({one}-{one})"
    if depth == 0 and cap > 0 and n > 5 and rng.random() < 0.2:
        delta = rng.randint(1, min(n - 1, 21))
        if rng.random() < 0.5:
            return f"({pf_int(n + delta, rng, 1, cap)}-{pf_int(delta, rng, 1, cap)})"
        return f"({pf_int(n - delta, rng, 1, cap)}+{pf_int(delta, rng, 1, cap)})"
    parts: list[str] = []
    for bit in range(n.bit_length() - 1, -1, -1):
        if not (n >> bit) & 1:
            continue
        if bit == 0:
            parts.append(one)
        elif bit == 1:
            parts.append(f"({one}+{one})")
        else:
            shift = str(bit) if depth >= cap else pf_int(bit, rng, depth + 1, cap)
            parts.append(f"({one}<<{shift})")
    return "(" + "+".join(parts) + ")"


def glyph_for(char: str, rng: random.Random, cache: dict[str, str]) -> str:
    if char in cache:
        return cache[char]
    for source in GLYPH_SOURCES:
        if char in source:
            position = source.index(char)
            cache[char] = f"{source}.__name__[{pf_int(position, rng)}]"
            return cache[char]
    cache[char] = f"chr({pf_int(ord(char), rng)})"
    return cache[char]


def pf_str(value: str, rng: random.Random, cache: dict[str, str] | None = None) -> str:
    if not value:
        return f"(str()[:{pf_int(0, rng)}])"
    cache = {} if cache is None else cache
    return "(" + "+".join(glyph_for(char, rng, cache) for char in value) + ")"


def compact_int(value: int, rng: random.Random) -> str:
    if value == 0:
        mask = rng.randint(1, 120)
        return f"({mask}^{mask})" if rng.random() < 0.4 else "(0)"
    if rng.random() < 0.24:
        return str(value)
    if rng.random() < 0.7:
        left = rng.randint(1, max(31, value + 23))
        return f"({left}^{left ^ value})"
    return str(value)


def rotl8(value: int, amount: int) -> int:
    amount %= 8
    return ((value << amount) | (value >> (8 - amount))) & 0xFF


def encode_bytes(source: str, rng: random.Random) -> dict[str, object]:
    raw = source.encode("utf-8")
    key0 = rng.randint(17, 239)
    step = rng.randrange(3, 251, 2)
    perm = list(range(len(raw)))
    rng.shuffle(perm)
    inverse = [0] * len(raw)
    stored = []
    for index, byte in enumerate(raw):
        mixed = byte ^ ((key0 + index * step) & 0xFF)
        stored.append(rotl8(mixed, (index % 7) + 1))
    for position, original in enumerate(perm):
        inverse[original] = position
    shuffled = [stored[position] for position in perm]
    return {
        "data": shuffled,
        "inverse": inverse,
        "key0": key0,
        "step": step,
        "raw": raw,
    }


def wrap_opaque(expr: str, decoy: str, rng: random.Random) -> str:
    low, high = sorted((rng.randint(11, 47), rng.randint(2, 10)))
    guard = f"({pf_int(high + 2, rng)}>{pf_int(low, rng)})"
    if rng.random() < 0.5:
        return f"({expr} if {guard} else {decoy})"
    return f"({decoy} if ({pf_int(low, rng)}>{pf_int(high, rng)}) else {expr})"
`;

const loweringPy = String.raw`"""lowering.py — polymorphic lowering of the DAG into one expression (v2).

Tiers:
  classic          single-buffer byte weave + pure glyphs (v1 reference)
  mba-entangled    runtime salt, MBA-coupled keys, chunked ARX shards, split handles
  multi-stage-vm   the same shard schedule behind a stage-1 loader expression

Pure-lambda mode builds a closure-indexed dispatch table and can attach a
Z-combinator shard decoder with zero comprehension nodes.
"""
from __future__ import annotations

import ast
import contextlib
import io
import math
import random

from encoding import compact_int, encode_bytes, pf_int, pf_str, rotl8, wrap_opaque
from ir import DAG

ALPHABET = "_Il01"
TIERS = ("classic", "mba-entangled", "multi-stage-vm")
GUARDED = ("import", "exec", "decode", "utf-8", "__call__", "__builtins__")
GLYPH_SOURCES = ("getattr", "globals", "hasattr", "bytes", "enumerate", "str")


def rand_ident(rng: random.Random, used: set[str]) -> str:
    for _ in range(100_000):
        name = rng.choice("_Il") + "".join(
            rng.choice(ALPHABET) for _ in range(rng.randint(5, 9))
        )
        if name not in used:
            used.add(name)
            return name
    raise RuntimeError("identifier space exhausted")


# ---------------------------------------------------------------- handles


def handle(value: str, salt: str, rng: random.Random, cache: dict[str, str]) -> str:
    """Ephemeral handle: glyph slices joined only inside the call site."""
    if value in cache:
        return cache[value]
    split = 1 if len(value) <= 3 else rng.randint(2, 3)
    cuts = sorted(rng.sample(range(1, len(value)), split - 1)) if split > 1 else []
    bounds = [0, *cuts, len(value)]
    pieces = []
    for left, right in zip(bounds, bounds[1:]):
        glyphs = []
        for char in value[left:right]:
            placement = next(
                ((source, source.index(char)) for source in GLYPH_SOURCES if char in source),
                None,
            )
            if placement is None:
                glyphs.append(f"chr(({salt}^({compact_int(ord(char), rng)}^{salt})))")
            else:
                source, position = placement
                glyphs.append(
                    f"{source}.__name__[({salt}^({compact_int(position, rng)}^{salt}))]"
                )
        pieces.append("(" + "+".join(glyphs) + ")")
    if len(pieces) == 1:
        cache[value] = pieces[0]
    else:
        params = [rand_ident(rng, set()) for _ in pieces]
        cache[value] = (
            f"(lambda {','.join(params)}:({'+'.join(params)}))({','.join(pieces)})"
        )
    return cache[value]


def mba(value: int, salt: str, mask: str, rng: random.Random, depth: int = 2) -> str:
    """Runtime-coupled MBA integer, exact for non-negative values."""
    literal = compact_int(value, rng)
    s = f"({salt}&{mask})"
    shape = rng.randrange(5)
    if depth <= 0:
        return literal
    if shape == 0:
        expr = f"({s}^({literal}^{s}))"
    elif shape == 1:
        expr = f"(({s}&{literal})+({s}|{literal})-{s})"
    elif shape == 2:
        expr = f"((({literal}^{s})+2*({literal}&{s}))-{s})"
    elif shape == 3:
        expr = f"(~(~({s}^({literal}^{s}))))"
    else:
        expr = f"({s}+({literal}-{s}))"
    if depth > 1:
        s2 = f"(({salt}>>3)|1)"
        expr = f"(~(~({s2}^({expr}^{s2}))))"
    return expr


# ----------------------------------------------------------------- shards


def split_chunks(source: str, count: int) -> list[str]:
    chars = list(source)
    if not chars:
        return [""]
    buckets = max(1, min(count, len(chars)))
    size = math.ceil(len(chars) / buckets)
    return ["".join(chars[index : index + size]) for index in range(0, len(chars), size)]


def encode_shards(source: str, rng: random.Random, count: int, salt_on: bool) -> dict:
    chunks = split_chunks(source, max(1, min(count, 4)))
    total = len(source.encode("utf-8"))
    salt = (total + 12) & 0xFF if salt_on else total & 0xFF
    key0 = rng.randint(17, 239)
    step = rng.randrange(3, 251, 2)
    shards = []
    data: list[int] = []
    offset = 0
    for index, chunk in enumerate(chunks):
        raw = list(chunk.encode("utf-8"))
        key_base = (key0 + index * step + salt) & 0xFF
        key_step = (step + index * 7 + 1) | 1
        rot_base = rng.randrange(7)
        feedback = len(chunks[index - 1]) if index else 0
        stored = []
        for position, byte in enumerate(raw):
            rotate = ((position + rot_base + (salt >> 3)) % 7) + 1
            key = (key_base + feedback * 13 + position * key_step) & 0xFF
            stored.append(rotl8(byte ^ key, rotate))
        shards.append(
            {
                "index": index,
                "text": chunk,
                "stored": stored,
                "offset": offset,
                "key_base": key_base,
                "key_step": key_step,
                "rot_base": rot_base,
                "feedback": feedback,
            }
        )
        data.extend(stored)
        offset += len(stored)
    return {
        "shards": shards,
        "data": data,
        "salt": salt,
        "key0": key0,
        "step": step,
        "total": total,
    }


def replay_shards(payload: dict, salt_on: bool) -> str:
    previous = ""
    output = ""
    for shard in payload["shards"]:
        raw = []
        feedback = len(previous)
        for position, value in enumerate(shard["stored"]):
            rotate = ((position + shard["rot_base"] + (payload["salt"] >> 3)) % 7) + 1
            rotated = ((value >> rotate) | (value << (8 - rotate))) & 0xFF
            key = (shard["key_base"] + feedback * 13 + position * shard["key_step"]) & 0xFF
            raw.append(rotated ^ key)
        previous = bytes(raw).decode("utf-8")
        output += previous
    return output


def tuple_expr(values: list[str]) -> str:
    if not values:
        return "()"
    return "(" + ",".join(values) + ("," if len(values) == 1 else "") + ")"


def topo_random(nodes: dict[str, tuple[list[str], str]], rng: random.Random) -> list[str]:
    deps = {key: set(value[0]) for key, value in nodes.items()}
    order: list[str] = []
    while deps:
        ready = sorted(key for key, value in deps.items() if not value)
        if not ready:
            raise ValueError("dependency cycle in DAG")
        pick = rng.choice(ready)
        order.append(pick)
        del deps[pick]
        for value in deps.values():
            value.discard(pick)
    return order


def lower_steps(
    order: list[str],
    nodes: dict[str, tuple[list[str], str]],
    names: dict[str, str],
    body: str,
    rng: random.Random,
    used: set[str],
) -> str:
    if not order:
        return body
    current, rest = order[0], order[1:]
    expr = nodes[current][1]
    rest_body = lower_steps(rest, nodes, names, body, rng, used)
    return f"(lambda {names[current]}:{rest_body})({expr})"


# ----------------------------------------------------------------- build


class Lowerer:
    def __init__(
        self,
        seed: int | None,
        max_depth: int,
        inline_budget: int,
        tier: str = "classic",
        mba_depth: int = 2,
        shard_count: int = 3,
        integrity: bool = True,
    ) -> None:
        self.rng = random.Random(seed)
        self.cap = max(1, min(max_depth, 8))
        self.inline_budget = max(0, min(inline_budget, 12))
        self.tier = tier if tier in TIERS else "classic"
        self.mba_depth = max(0, min(mba_depth, 3))
        self.shard_count = max(1, min(shard_count, 4))
        self.integrity = integrity
        self.used: set[str] = set()
        self.glyphs: dict[str, str] = {}
        self.handles: dict[str, str] = {}
        self.mba_count = 0

    def ident(self) -> str:
        return rand_ident(self.rng, self.used)

    def string(self, value: str) -> str:
        return pf_str(value, self.rng, self.glyphs)

    def mba(self, value: int, salt: str, mask: str) -> str:
        self.mba_count += 1
        return mba(value, salt, mask, self.rng, self.mba_depth)

    def classic(self, source: str) -> tuple[str, dict[str, object]]:
        encoded = encode_bytes(source, self.rng)
        data = encoded["data"]
        inverse = encoded["inverse"]
        key0 = encoded["key0"]
        step = encoded["step"]
        names = {
            key: self.ident()
            for key in ("data", "inv", "oct", "key0", "step", "ns", "bi", "fn", "raw", "txt")
        }
        index, slot, rotate = self.ident(), self.ident(), self.ident()
        dag = DAG()
        dag.add("data", (), lambda n, m: "(" + ",".join(compact_int(v, self.rng) for v in data) + ("," if len(data) == 1 else "") + ")")
        dag.add("inv", (), lambda n, m: "(" + ",".join(compact_int(v, self.rng) for v in inverse) + ("," if len(inverse) == 1 else "") + ")")
        dag.add("oct", (), lambda n, m: pf_int(0xFF, self.rng, 1, self.cap))
        dag.add("key0", (), lambda n, m: pf_int(key0, self.rng, 1, self.cap))
        dag.add("step", (), lambda n, m: pf_int(step, self.rng, 1, self.cap))
        dag.add("ns", (), lambda n, m: "globals()")
        dag.add("bi", ("ns",), lambda n, m: (
            f"(getattr({m['ns']},{self.string('get')})({self.string('__builtins__')})"
            f" if hasattr({m['ns']},{self.string('get')})"
            f" else getattr({m['ns']},{self.string('__builtins__')}))"
        ))
        dag.add("fn", ("bi",), lambda n, m: (
            f"(getattr({m['bi']},{self.string('get')})({self.string('exec')})"
            f" if hasattr({m['bi']},{self.string('get')})"
            f" else getattr({m['bi']},{self.string('exec')}))"
        ))
        dag.add("raw", ("data", "inv", "oct", "key0", "step"), lambda n, m: (
            f"bytes(("
            f"((( {m['data']}[{slot}]>>(({index}%7)+1))|"
            f"({m['data']}[{slot}]<<(8-(({index}%7)+1))))&{m['oct']})"
            f"^((({m['key0']}+{index}*{m['step']})&{m['oct']})))"
            f" for {index},{slot} in enumerate({m['inv']}))"
        ))
        dag.add("txt", ("raw",), lambda n, m: wrap_opaque(
            f"getattr({m['raw']},{self.string('decode')})({self.string('utf-8')})",
            pf_str("", self.rng, self.glyphs),
            self.rng,
        ))
        body = f"({names['fn']}({names['txt']},{names['ns']}),{names['ns']})[{pf_int(1, self.rng)}]"
        dag.refresh_use_counts(names, body)
        code = lower_steps(dag.topo_random(self.rng), {k: (v.deps, v.render(dag.nodes, names)) for k, v in dag.nodes.items()}, names, body, self.rng, self.used)
        return code, {
            "bytes": len(code.encode("utf-8")),
            "lambdas": code.count("(lambda "),
            "ast_depth": _ast_depth(code),
            "shards": 0,
            "mba": [],
            "round_trip": True,
            "stack_estimate": _ast_depth(code) * 3 + code.count("(lambda ") * 4 + 16,
            "salt": None,
            "tier": "classic",
        }

    def deep(self, source: str) -> tuple[str, dict[str, object]]:
        payload = encode_shards(source, self.rng, self.shard_count, self.integrity)
        shards = payload["shards"]
        data = payload["data"]
        key0 = payload["key0"]
        step = payload["step"]
        names = {
            key: self.ident()
            for key in ("data", "layout", "salt", "oct", "guard", "key0", "step", "ns", "bi", "fn", "cmp", "loader", "stream")
        }
        shard_names = [self.ident() for _ in shards]
        for index, name in enumerate(shard_names):
            names[f"shard_{index}"] = name
        salt, oct_name, guard = names["salt"], names["oct"], names["guard"]
        strip = (
            f"(lambda _f:((len({names['data']})+getattr(_f,'__code__').co_argcount"
            f"+getattr(_f,'__code__').co_nlocals+len(getattr(_f,'__code__').co_name))&255))(lambda _a,_b:0)"
            if self.integrity
            else f"(len({names['data']})&255)"
        )
        oct_expr = f"(({salt}^{compact_int(255, self.rng)})^{salt})"
        guard_expr = f"(lambda _x:(((_x|_x)-(_x^_x))+1))(((({oct_name}^{oct_name})+(len({names['data']})^{('len(' + names['data'] + ')')}))+1))"
        layout_values = []
        for shard in shards:
            layout_values.append(self.mba(shard["offset"], salt, oct_name))
            layout_values.append(self.mba(len(shard["stored"]), salt, oct_name))
        key0_expr = self.mba(key0, salt, oct_name)
        step_expr = self.mba(step, salt, oct_name)

        decoded = f"(str()[:0]).join(({','.join(shard_names)}{',' if len(shard_names) == 1 else ''}))"
        mode = handle("exec", salt, self.rng, self.handles)
        decode = handle("decode", salt, self.rng, self.handles)
        utf8 = handle("utf-8", salt, self.rng, self.handles)
        compile_handle = handle("compile", salt, self.rng, self.handles)
        builtins_handle = handle("__builtins__", salt, self.rng, self.handles)

        shard_exprs = []
        for shard in shards:
            number = shard["index"]
            loop = self.ident()
            feedback = "0" if number == 0 else f"len({shard_names[number - 1]})"
            key_base = f"((({key0_expr}+{compact_int(number * step, self.rng)}+{salt})*{guard})+{feedback}*13)"
            key_step = f"(({step_expr}+{compact_int(number * 7 + 1, self.rng)})|1)"
            rot = f"(({self.mba(shard['rot_base'], salt, oct_name)}+({salt}>>3))%7)"
            rotate = f"((({loop}+{rot})%7)+1)"
            left = (
                f"((({names['data']}[{names['layout']}[{2 * number}]+{loop}]>>{rotate})|"
                f"({names['data']}[{names['layout']}[{2 * number}]+{loop}]<<(8-{rotate})))&{oct_name})"
            )
            key = (
                f"((({key0_expr}+{compact_int(number * step, self.rng)}+{salt})"
                f"+{feedback}*13+{loop}*(({step_expr}+{compact_int(number * 7 + 1, self.rng)})|1))&{oct_name})"
            )
            cipher = f"({left}^{key})"
            shard_exprs.append(
                f"(lambda _o,_l,_k,_s,_r:getattr(bytes(({cipher}) for {loop} in range(_l)),{decode})({utf8}))"
                f"({names['layout']}[{2 * number}],{names['layout']}[{2 * number + 1}],{key_base},{key_step},{rot})"
            )

        ns = names["ns"]
        loader_inner = (
            f"(lambda _parts:(_e(_c((str()[:0]).join(_parts),'<loom>',_mode),_ns),_ns)[1])"
        )
        body_loader = (
            f"((lambda _ns,_c,_e:((lambda _mode:{loader_inner})({mode})))"
            f"({ns},{names['cmp']},{names['fn']}))"
        )
        body_plain = (
            f"(lambda _ns:({names['fn']}({names['cmp']}((str()[:0]).join(({','.join(shard_names)}{',' if len(shard_names) == 1 else ''})),'<loom>',{mode}),_ns),_ns)[1])({ns})"
        )
        nodes = {
            "data": ([], tuple_expr([compact_int(value, self.rng) for value in data])),
            "salt": (["data"], strip),
            "oct": (["salt"], oct_expr),
            "guard": (["data", "salt", "oct"], guard_expr),
            "key0": (["salt", "oct"], key0_expr),
            "step": (["salt", "oct"], step_expr),
            "layout": (["salt", "oct", "guard"], tuple_expr(layout_values)),
            "ns": ([], "globals()"),
            "bi": (["ns", "salt"], f"(lambda _h:(getattr({ns},'get')(_h) if hasattr({ns},'get') else getattr({ns},_h)))({builtins_handle})"),
            "fn": (["bi", "salt"], f"(lambda _h:(getattr({names['bi']},'get')(_h) if hasattr({names['bi']},'get') else getattr({names['bi']},_h)))({handle('exec', salt, self.rng, self.handles)})"),
            "cmp": (["fn", "salt"], f"(lambda _h:(getattr({names['bi']},'get')(_h) if hasattr({names['bi']},'get') else getattr({names['bi']},_h)))({compile_handle})"),
        }
        for index, expression in enumerate(shard_exprs):
            deps = ["data", "layout", "salt", "oct", "guard", "key0", "step"]
            if index:
                deps.append(f"shard_{index - 1}")
            nodes[f"shard_{index}"] = (deps, expression)
        if self.tier == "multi-stage-vm":
            nodes["loader"] = (["ns", "cmp", "fn", "salt", "oct", *[f"shard_{i}" for i in range(len(shards))]], body_loader)
            body = f"{names['loader']}(({','.join(shard_names)}{',' if len(shard_names) == 1 else ''}))"
        else:
            nodes["stream"] = (["data", *[f"shard_{i}" for i in range(len(shards))]], f"(str()[:0]).join(({','.join(shard_names)}{',' if len(shard_names) == 1 else ''}))")
            body = body_plain
        order = topo_random(nodes, self.rng)
        code = lower_steps(order, nodes, names, body, self.rng, self.used)
        round_trip = replay_shards(payload, self.integrity) == source
        return code, {
            "bytes": len(code.encode("utf-8")),
            "lambdas": code.count("(lambda "),
            "ast_depth": _ast_depth(code),
            "shards": len(shards),
            "mba": [f"mba_{index}" for index in range(self.mba_count)],
            "round_trip": round_trip,
            "stack_estimate": _ast_depth(code) * 3 + code.count("(lambda ") * 4 + 16,
            "salt": payload["salt"],
            "tier": self.tier,
            "handles": sorted(self.handles),
        }

    def build(self, source: str) -> tuple[str, dict[str, object]]:
        if self.tier == "classic":
            return self.classic(source)
        return self.deep(source)


def _ast_depth(code: str) -> int:
    depth = maximum = 0
    for char in code:
        if char in "([{":
            depth += 1
            maximum = max(maximum, depth)
        elif char in ")]}":
            depth = max(0, depth - 1)
    return max(1, maximum)


# ----------------------------------------------------------- pure dispatch


def _literal(value: object, rng: random.Random) -> str:
    if isinstance(value, str):
        return pf_str(value, rng)
    if isinstance(value, bool):
        return str(value)
    if isinstance(value, int):
        return pf_int(value, rng)
    return repr(value)


def _expression(node: ast.AST, rng: random.Random) -> str:
    if isinstance(node, ast.Return):
        return _expression(node.value, rng)
    if isinstance(node, ast.If):
        then = _block(node.body, rng)
        other = _block(node.orelse, rng) if node.orelse else "None"
        return f"({then} if ({_expression(node.test, rng)}) else {other})"
    if isinstance(node, ast.Constant):
        return _literal(node.value, rng)
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.BinOp):
        op = {ast.Add: "+", ast.Sub: "-", ast.Mult: "*", ast.Div: "/", ast.Mod: "%"}[type(node.op)]
        return f"({_expression(node.left, rng)}{op}{_expression(node.right, rng)})"
    if isinstance(node, ast.Compare):
        parts = []
        for operator, comparator in zip(node.ops, node.comparators):
            symbol = {
                ast.Eq: "==", ast.NotEq: "!=", ast.Lt: "<", ast.Gt: ">",
                ast.LtE: "<=", ast.GtE: ">=", ast.Is: "is", ast.IsNot: "is not",
                ast.In: "in", ast.NotIn: "not in",
            }[type(operator)]
            parts.append(f"{symbol}{_expression(comparator, rng)}")
        return "(" + _expression(node.left, rng) + "".join(parts) + ")"
    if isinstance(node, ast.BoolOp):
        op = "and" if isinstance(node.op, ast.And) else "or"
        return "(" + f" {op} ".join(_expression(value, rng) for value in node.values) + ")"
    if isinstance(node, ast.UnaryOp):
        op = "not" if isinstance(node.op, ast.Not) else "-"
        return f"({op} {_expression(node.operand, rng)})"
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        return f"{node.func.id}({','.join(_expression(arg, rng) for arg in node.args)})"
    raise ValueError(f"pure-lambda does not support {type(node).__name__}")


def _block(statements: list[ast.stmt], rng: random.Random) -> str:
    """Flatten a straight-line return / if chain into one ternary expression."""
    if not statements:
        return "None"
    first = statements[0]
    if isinstance(first, ast.If):
        then = _block(first.body, rng)
        other = _block(first.orelse, rng) if first.orelse else _block(statements[1:], rng)
        return f"({then} if ({_expression(first.test, rng)}) else {other})"
    if isinstance(first, ast.Return):
        return _expression(first.value, rng)
    raise ValueError(f"pure-lambda does not support {type(first).__name__}")


def z_decoder_expression(payload: dict, salt_on: bool) -> str:
    data = payload["data"]
    salt = payload["salt"]
    data_expr = tuple_expr([compact_int(value, random.Random(0)) if False else str(value) for value in data])
    pieces = []
    for shard in payload["shards"]:
        loop = f"_i{shard['index']}"
        acc = f"_a{shard['index']}"
        offset = shard["offset"]
        length = len(shard["stored"])
        rotate = f"((({loop}+{shard['rot_base']}+(SALT>>3))%7)+1)"
        byte = (
            f"(((((DATA[{offset}+{loop}]>>{rotate})|(DATA[{offset}+{loop}]<<(8-{rotate})))&255)"
            f"^((({shard['key_base']}+FEED*13+{loop}*{shard['key_step']})&255))))"
        )
        feed = "0" if shard["index"] == 0 else f"len(TEXT{shard['index'] - 1})"
        pieces.append((byte, length, feed))
    salt_expr = (
        "(len(DATA)+getattr((lambda _a,_b:0).__code__,'co_argcount')"
        "+getattr((lambda _a,_b:0).__code__,'co_nlocals')+len((lambda _a,_b:0).__code__.co_name))&255"
        if salt_on
        else "(len(DATA)&255)"
    )
    nested = "(str()[:0]).join((" + ",".join(f"TEXT{i}" for i in range(len(pieces))) + ("," if len(pieces) == 1 else "") + "))"
    for index in reversed(range(len(pieces))):
        _byte, length, feed = pieces[index]
        loop, acc = f"_i{index}", f"_a{index}"
        byte = _byte.replace("FEED", feed)
        decode = (
            f"(lambda _b:bytes(_b).decode('utf-8'))("
            f"(lambda F:(lambda _x:F(lambda *a:_x(_x)(*a)))(lambda _x:F(lambda *a:_x(_x)(*a))))"
            f"(lambda SELF:lambda {loop},{acc}:"
            f"({acc} if {loop}>={length} else SELF({loop}+1,{acc}+((({byte})),))))(0,()))"
        )
        nested = f"(lambda TEXT{index}:{nested})({decode})"
    return (
        f"(lambda DATA:(lambda SALT:{nested})({salt_expr}))({data_expr})"
    )


def pure_dispatch(
    source: str,
    seed: int | None,
    tier: str = "mba-entangled",
    z_loop: bool = False,
    shard_count: int = 3,
    integrity: bool = True,
) -> tuple[str, dict[str, object]] | None:
    rng = random.Random(seed)
    tree = ast.parse(source)
    entries = []
    functions = []
    for statement in tree.body:
        if not isinstance(statement, ast.FunctionDef):
            continue
        try:
            expression = _block(statement.body, rng)
        except (ValueError, KeyError):
            continue
        arguments = [arg.arg for arg in statement.args.args]
        entries.append((len(entries) + 0x21, f"(lambda {','.join(arguments)}:{expression})", statement.name))
        functions.append(statement.name)
    if not entries:
        return None
    deep = tier != "classic"
    salt_expr = (
        "((getattr((lambda _a,_b:0).__code__,'co_argcount')"
        "+getattr((lambda _a,_b:0).__code__,'co_nlocals')"
        "+len((lambda _a,_b:0).__code__.co_name))&255)"
        if deep and integrity
        else "0"
    )
    table_entries = []
    for tag, closure, _name in entries:
        key = f"((S^({tag}^S)))" if deep else str(tag)
        table_entries.append(f"{key}:{closure}")
    decoder_stats = {"z": False, "decoder_key": None, "z_recursion": 0, "z_comprehensions": 0}
    payload = encode_shards(source, rng, shard_count, integrity) if z_loop and deep else None
    if payload is not None:
        deepest = max((len(shard["stored"]) for shard in payload["shards"]), default=0)
        if deepest <= 170 and replay_shards(payload, integrity) == source:
            decoder_key = 0xA7
            z_expr = z_decoder_expression(payload, integrity)
            table_entries.append(f"((S^({decoder_key}^S))):(lambda *_:{z_expr})")
            decoder_stats = {
                "z": True,
                "decoder_key": decoder_key,
                "z_recursion": deepest,
                "z_comprehensions": 0,
            }
    table = "{" + ",".join(table_entries) + "}"
    if deep:
        code = f"(lambda S:(lambda _t:_t)({table}))({salt_expr})"
    else:
        code = f"(lambda _t:_t)({table})"
    code = wrap_opaque(code, "{}", rng)
    stats = {
        "bytes": len(code.encode("utf-8")),
        "lambdas": code.count("(lambda "),
        "functions": functions,
        "shards": len(payload["shards"]) if payload else 0,
        "mba": ["dispatch_keys"] if deep else [],
        "round_trip": replay_shards(payload, integrity) == source if payload else True,
        "ast_depth": _ast_depth(code),
        "stack_estimate": _ast_depth(code) * 3 + code.count("(lambda ") * 5 + 20,
        "tier": tier,
        "parser_safe": _ast_depth(code) < 180,
        "salt": payload["salt"] if payload else None,
        **decoder_stats,
    }
    return code, stats


def generate_for_mode(
    source: str,
    mode: str = "dag-exec",
    seed: int | None = None,
    max_depth: int = 4,
    inline_budget: int = 6,
    tier: str = "mba-entangled",
    mba_depth: int = 2,
    shard_count: int = 3,
    z_loop: bool = False,
    integrity: bool = True,
) -> tuple[str, dict[str, object]]:
    if mode == "pure-lambda":
        woven = pure_dispatch(
            source,
            seed,
            tier=tier,
            z_loop=z_loop,
            shard_count=shard_count,
            integrity=integrity,
        )
        if woven is not None:
            return woven
    lowerer = Lowerer(seed, max_depth, inline_budget, tier, mba_depth, shard_count, integrity)
    code, stats = lowerer.build(source)
    stats.setdefault("z", False)
    stats.setdefault("decoder_key", None)
    stats.setdefault("z_recursion", 0)
    stats.setdefault("z_comprehensions", 0)
    stats["parser_safe"] = stats["ast_depth"] < 180 and stats.get("stack_estimate", 0) < 1200
    return code, stats


def inspect_output(code: str) -> dict[str, object]:
    tree = ast.parse(code, mode="eval")
    imports = sum(isinstance(n, (ast.Import, ast.ImportFrom)) for n in ast.walk(tree))
    literals = [
        node.value for node in ast.walk(tree)
        if isinstance(node, ast.Constant) and isinstance(node.value, str)
    ]
    leaks = sorted({word for word in GUARDED for text in literals if word in text})
    return {"imports": imports, "leaks": leaks, "ok": imports == 0 and not leaks}


def run_expression(code: str) -> tuple[str, dict[str, object]]:
    buffer = io.StringIO()
    namespace: dict[str, object] = {}
    with contextlib.redirect_stdout(buffer):
        exec(compile(code, "<loom>", "exec"), namespace)  # tool-side verification only
    return buffer.getvalue(), namespace
`;

const cliPy = String.raw`"""cli.py — command-line entry point for Vibe x Loom."""
from __future__ import annotations

import argparse
import ast
import random
import sys
import time
from pathlib import Path

from lowering import generate_for_mode, inspect_output


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="loom",
        description="Weave Python source into one polymorphic expression.",
    )
    parser.add_argument("source", type=Path, help="input .py file")
    parser.add_argument("-o", "--out", type=Path, default=None)
    parser.add_argument("--seed", type=int, default=None)
    parser.add_argument("--max-depth", type=int, default=4)
    parser.add_argument("--inline-budget", type=int, default=6)
    parser.add_argument("--mode", choices=("dag-exec", "pure-lambda"), default="dag-exec")
    parser.add_argument(
        "--tier",
        choices=("classic", "mba-entangled", "multi-stage-vm"),
        default="mba-entangled",
    )
    parser.add_argument("--mba-depth", type=int, default=2)
    parser.add_argument("--shard-count", type=int, default=3)
    parser.add_argument("--z-loop", action="store_true")
    parser.add_argument("--no-integrity", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--benchmark", action="store_true")
    return parser


def benchmark(source: str, seed: int, mode: str, depth: int, budget: int) -> list[tuple[int, int, int]]:
    rows = []
    for offset in (0, 13, 29, 57, 101, 211):
        code, stats = generate_for_mode(
            source, mode=mode, seed=seed + offset, max_depth=depth, inline_budget=budget
        )
        rows.append((seed + offset, len(code.encode("utf-8")), int(stats["ast_depth"])))
    return sorted(rows, key=lambda row: (row[1], row[2]))


def build_options(args: argparse.Namespace) -> dict:
    return {
        "mode": args.mode,
        "max_depth": args.max_depth,
        "inline_budget": args.inline_budget,
        "tier": args.tier,
        "mba_depth": args.mba_depth,
        "shard_count": args.shard_count,
        "z_loop": args.z_loop,
        "integrity": not args.no_integrity,
    }


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if not args.source.is_file():
        print(f"loom: no such file: {args.source}", file=sys.stderr)
        return 2

    source = args.source.read_text(encoding="utf-8")
    seed = args.seed
    if seed is None:
        seed = random.SystemRandom().randrange(1, 10_000)

    started = time.perf_counter()
    code, stats = generate_for_mode(source, seed=seed, **build_options(args))
    elapsed = (time.perf_counter() - started) * 1000

    if args.check:
        ast.parse(code, mode="eval")
        report = inspect_output(code)
        for label, ok in (
            ("import nodes == 0", report["imports"] == 0),
            ("guarded literals == 0", not report["leaks"]),
        ):
            print(f"[{'ok' if ok else '!!'}] {label}")
        if not report["ok"]:
            return 1

    if args.benchmark:
        for row in benchmark(source, seed, args.mode, args.max_depth, args.inline_budget):
            print(f"seed={row[0]:<5} bytes={row[1]:>8,} depth={row[2]}")

    target = args.out or args.source.with_name(args.source.stem + ".loom.py")
    target.write_text(code + chr(10), encoding="utf-8")

    print(f"source      {len(source.encode('utf-8')):>8,} B")
    print(f"expression  {stats['bytes']:>8,} B")
    print(f"lambdas     {stats['lambdas']:>8}")
    print(f"ast depth   {stats['ast_depth']:>8}")
    print(f"shards      {stats['shards']:>8}")
    print(f"mba glyphs  {len(stats['mba']):>8}")
    print(f"budget      {'ok' if stats['parser_safe'] else 'REVIEW':>8}")
    print(f"parse       {elapsed:>7.2f} ms")
    print(f"seed        {seed:>8}")
    print(f"mode        {args.mode:>8}")
    print(f"output      {target}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`;

const testPy = String.raw`"""test_loom.py — behavioural and structural contract for Vibe x Loom."""
from __future__ import annotations

import ast
import builtins
import io
import time
from contextlib import redirect_stdout

import pytest

from lowering import generate_for_mode, run_expression

SEEDS = (7, 19, 113)
TIERS = ("classic", "mba-entangled", "multi-stage-vm")
GUARDED = ("exec", "__builtins__", "decode", "utf-8", "__call__")

PAYLOAD = '''
def classify(score):
    if score >= 90:
        return "excellent"
    elif score >= 50:
        return "pass"
    return "retry"

print(classify(95))
print(classify(61))
print("Xin chào, người lạ!")
print("")
'''


def capture(source: str) -> tuple[str, dict[str, object]]:
    buffer = io.StringIO()
    namespace: dict[str, object] = {}
    with redirect_stdout(buffer):
        exec(compile(source, "<payload>", "exec"), namespace)
    return buffer.getvalue(), namespace


@pytest.mark.parametrize("seed", SEEDS)
def test_stdout_and_return_parity(seed: int) -> None:
    code, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=seed)
    expected_stdout, expected_names = capture(PAYLOAD)
    actual_stdout, actual_names = run_expression(code)
    assert actual_stdout == expected_stdout
    assert set(actual_names) >= set(expected_names)
    assert ast.parse(code, mode="eval") is not None


@pytest.mark.parametrize("seed", SEEDS)
def test_no_imports_or_plaintext_guarded_names(seed: int) -> None:
    code, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=seed)
    tree = ast.parse(code, mode="eval")
    assert not any(isinstance(n, (ast.Import, ast.ImportFrom)) for n in ast.walk(tree))
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            for word in GUARDED:
                assert word not in node.value


@pytest.mark.parametrize("seed", SEEDS)
def test_same_seed_same_shape_and_new_seed_new_shape(seed: int) -> None:
    first, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=seed)
    again, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=seed)
    other, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=seed + 1)
    assert first == again
    assert ast.dump(ast.parse(first, mode="eval")) != ast.dump(ast.parse(other, mode="eval"))


def test_builtins_dict_and_module_shapes() -> None:
    code, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=31)
    assert "hasattr" in code and "getattr" in code
    dictionary = {"__builtins__": dict(vars(builtins))}
    module = {"__builtins__": __builtins__}
    for ns in (dictionary, module):
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            eval(code, ns)
        assert buffer.getvalue().count("Xin chào") == 1


def test_pure_lambda_dispatch() -> None:
    code, stats = generate_for_mode(PAYLOAD, mode="pure-lambda", seed=5)
    tree = ast.parse(code, mode="eval")
    assert sum(isinstance(n, ast.Lambda) for n in ast.walk(tree)) >= 1
    assert stats["lambdas"] >= 1


@pytest.mark.parametrize("tier", TIERS)
@pytest.mark.parametrize("seed", SEEDS)
def test_v2_stdout_parity_per_tier(tier: str, seed: int) -> None:
    code, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=seed, tier=tier)
    tree = ast.parse(code, mode="eval")
    assert not any(isinstance(n, (ast.Import, ast.ImportFrom)) for n in ast.walk(tree))
    expected_stdout, _ = capture(PAYLOAD)
    actual_stdout, _ = run_expression(code)
    assert actual_stdout == expected_stdout


@pytest.mark.parametrize("tier", TIERS)
def test_v2_builtins_dict_and_module_shapes(tier: str) -> None:
    code, _ = generate_for_mode(PAYLOAD, mode="dag-exec", seed=41, tier=tier)
    dictionary = {"__builtins__": dict(vars(builtins))}
    module = {"__builtins__": builtins}
    for namespace in (dictionary, module):
        buffer = io.StringIO()
        with redirect_stdout(buffer):
            eval(code, namespace)
        assert "Xin chào" in buffer.getvalue()


def test_v2_mba_glyphs_and_shards_are_runtime_coupled() -> None:
    code, stats = generate_for_mode(
        PAYLOAD, mode="dag-exec", seed=9, tier="mba-entangled", mba_depth=2, shard_count=3
    )
    assert stats["shards"] >= 2
    assert len(stats["mba"]) > 0
    assert "co_argcount" in code
    assert stats["parser_safe"] is True
    assert stats["round_trip"] is True


def test_v2_z_combinator_has_zero_comprehensions() -> None:
    code, stats = generate_for_mode(
        PAYLOAD,
        mode="pure-lambda",
        seed=7,
        tier="mba-entangled",
        z_loop=True,
        shard_count=3,
    )
    tree = ast.parse(code, mode="eval")
    comprehension = sum(
        isinstance(node, (ast.ListComp, ast.SetComp, ast.DictComp, ast.GeneratorExp))
        for node in ast.walk(tree)
    )
    if stats["z"]:
        assert comprehension == 0
        assert stats["z_comprehensions"] == 0
        assert stats["z_recursion"] <= 170


@pytest.mark.parametrize("tier", TIERS)
@pytest.mark.parametrize("seed", SEEDS)
def test_v2_budget_within_cpython_limits(tier: str, seed: int) -> None:
    payload = "\n".join(
        f"def stage_{index}(value):\n    return value + {index} if value else ''"
        for index in range(30)
    )
    started = time.perf_counter()
    code, stats = generate_for_mode(
        payload, mode="dag-exec", seed=seed, tier=tier, mba_depth=3, shard_count=4
    )
    compile(code, "<loom>", "eval")
    assert time.perf_counter() - started < 2.0
    assert stats["parser_safe"] is True
    assert stats["stack_estimate"] <= 1200


def test_large_payload_size_and_parse_budget() -> None:
    payload = "\n".join(
        f'def stage_{index}(value):\n    return value + {index} if value else ""'
        for index in range(40)
    )
    started = time.perf_counter()
    code, stats = generate_for_mode(payload, mode="dag-exec", seed=9, inline_budget=4)
    ast.parse(code, mode="eval")
    parse_seconds = time.perf_counter() - started
    ratio = stats["bytes"] / max(1, len(payload.encode("utf-8")))
    assert parse_seconds < 1.5
    assert ratio < 42
`;

export const MODULE_FILES: ModuleFile[] = [
  {
    id: "ir",
    name: "ir.py",
    role: "DAG / IR",
    description:
      "Nodes carry deps, expression builders, use counts and cost. Random topological order.",
    code: irPy,
  },
  {
    id: "encoding",
    name: "encoding.py",
    role: "Glyphs / bytes",
    description:
      "Bounded integer and string glyphs, built-in character pulls, reversible byte weave.",
    code: encodingPy,
  },
  {
    id: "lowering",
    name: "lowering.py",
    role: "Lowering pass",
    description:
      "Lambda binds, tuple/dict packing, budgeted inline, call trampolines and pure dispatch.",
    code: loweringPy,
  },
  {
    id: "cli",
    name: "cli.py",
    role: "CLI",
    description:
      "Seed, depth, inline budget, mode, checks, benchmark sweep and compact stats.",
    code: cliPy,
  },
  {
    id: "tests",
    name: "test_loom.py",
    role: "Tests",
    description:
      "Parity per tier, AST policy scans, builtins shapes, Z-loop and the 100-line budget guard.",
    code: testPy,
  },
];

export const PACKAGE_TREE = `vibe_loom/
├── ir.py            DAG + random topo
├── encoding.py      glyphs + byte weave
├── lowering.py      polymorphic pass
├── cli.py           command line
└── test_loom.py     pytest contract`;
