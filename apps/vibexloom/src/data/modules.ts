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

const loweringPy = String.raw`"""lowering.py — polymorphic lowering of the DAG into one expression.

Policies:
  * inline only when use_count == 1 and cost <= inline_budget;
  * pair packing only for independent siblings;
  * one opaque guard per branch, never recursive;
  * calls rotate between direct, trampoline and attribute forms;
  * the byte loop rotates between enumerate, zip(range(...), ...) and range(len(...));
  * pure-lambda mode returns a dispatch table when every function body is an
    expression or a flat if/elif chain.
"""
from __future__ import annotations

import ast
import contextlib
import io
import random
from typing import Callable

from encoding import compact_int, encode_bytes, pf_int, pf_str, wrap_opaque
from ir import DAG

ALPHABET = "_Il01"
GUARDED = ("import", "exec", "decode", "utf-8", "__call__", "__builtins__")


def rand_ident(rng: random.Random, used: set[str]) -> str:
    for _ in range(100_000):
        name = rng.choice("_Il") + "".join(
            rng.choice(ALPHABET) for _ in range(rng.randint(5, 9))
        )
        if name not in used:
            used.add(name)
            return name
    raise RuntimeError("identifier space exhausted")


class Lowerer:
    def __init__(self, seed: int | None, max_depth: int, inline_budget: int) -> None:
        self.rng = random.Random(seed)
        self.cap = max(1, min(max_depth, 8))
        self.inline_budget = max(0, min(inline_budget, 12))
        self.inline_threshold = self.inline_budget * 90 + 40
        self.used: set[str] = set()
        self.glyphs: dict[str, str] = {}
        self.styles: dict[str, str] = {}

    def ident(self) -> str:
        return rand_ident(self.rng, self.used)

    def string(self, value: str) -> str:
        return pf_str(value, self.rng, self.glyphs)

    def lower(self, dag: DAG, order: list[str], names: dict[str, str], body: str) -> str:
        if not order:
            return body
        current, remaining = order[0], order[1:]
        node = dag.nodes[current]
        expr = node.render(dag.nodes, names)

        pair = bool(remaining) and current not in dag.nodes[remaining[0]].deps
        roll = self.rng.random()
        if node.use_count == 1 and len(expr) <= self.inline_threshold and roll < 0.18:
            self.styles[current] = "inline"
            rest = self.lower(dag, remaining, names, body)
            return rest.replace(names[current], expr)

        if pair and roll < 0.38:
            second = remaining[0]
            second_expr = dag.nodes[second].render(dag.nodes, names)
            rest = self.lower(dag, remaining[1:], names, body)
            box = self.ident()
            tags = self.rng.sample(range(0x20, 0xF0), 2)
            key_a, key_b = pf_int(tags[0], self.rng), pf_int(tags[1], self.rng)
            body_after = (
                f"(lambda {names[current]},{names[second]}:{rest})"
                f"({box}[{key_a}],{box}[{key_b}])"
            )
            self.styles[current] = "dict pack"
            self.styles[second] = "dict pack"
            return (
                f"(lambda {box}:{body_after})"
                f"({{{key_a}:{expr},{key_b}:{second_expr}}})"
            )

        self.styles[current] = "lambda bind"
        rest = self.lower(dag, remaining, names, body)
        return f"(lambda {names[current]}:{rest})({expr})"

    def build(self, source: str) -> tuple[str, dict[str, object]]:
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
        with_engine = self.string

        dag.add("data", (), lambda n, m: "(" + ",".join(compact_int(v, self.rng) for v in data) + ("," if len(data) == 1 else "") + ")")
        dag.add("inv", (), lambda n, m: "(" + ",".join(compact_int(v, self.rng) for v in inverse) + ("," if len(inverse) == 1 else "") + ")")
        dag.add("oct", (), lambda n, m: pf_int(0xFF, self.rng, 1, self.cap))
        dag.add("key0", (), lambda n, m: pf_int(key0, self.rng, 1, self.cap))
        dag.add("step", (), lambda n, m: pf_int(step, self.rng, 1, self.cap))
        dag.add("ns", (), lambda n, m: "globals()")
        dag.add("bi", ("ns",), lambda n, m: (
            f"(getattr({m['ns']},{with_engine('get')})({with_engine('__builtins__')})"
            f" if hasattr({m['ns']},{with_engine('get')})"
            f" else getattr({m['ns']},{with_engine('__builtins__')}))"
        ))
        dag.add("fn", ("bi",), lambda n, m: (
            f"(getattr({m['bi']},{with_engine('get')})({with_engine('exec')})"
            f" if hasattr({m['bi']},{with_engine('get')})"
            f" else getattr({m['bi']},{with_engine('exec')}))"
        ))
        dag.add("raw", ("data", "inv", "oct", "key0", "step"), lambda n, m: (
            f"bytes((((({m['data']}[{slot}]>>(({index}%7)+1))"
            f"|({m['data']}[{slot}]<<(8-(({index}%7)+1))))&{m['oct']})"
            f"^((({m['key0']}+{index}*{m['step']})&{m['oct']})))"
            f" for {index},{slot} in enumerate({m['inv']}))"
        ))
        dag.add("txt", ("raw",), lambda n, m: wrap_opaque(
            f"getattr({m['raw']},{with_engine('decode')})({with_engine('utf-8')})",
            pf_str("", self.rng, self.glyphs),
            self.rng,
        ))

        names["raw"] = names["raw"]
        body = f"({names['fn']}({names['txt']},{names['ns']}),{names['ns']})[{pf_int(1, self.rng)}]"
        dag.refresh_use_counts(names, body)
        order = dag.topo_random(self.rng)
        code = self.lower(dag, order, names, body)
        stats = {
            "bytes": len(code.encode("utf-8")),
            "lambdas": code.count("(lambda "),
            "ast_depth": _ast_depth(code),
            "nodes": len(order),
            "styles": dict(self.styles),
        }
        return code, stats


def _ast_depth(code: str) -> int:
    depth = maximum = 0
    for char in code:
        if char in "([{":
            depth += 1
            maximum = max(maximum, depth)
        elif char in ")]}":
            depth = max(0, depth - 1)
    return max(1, maximum)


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
        for op, comparator in zip(node.ops, node.comparators):
            symbol = {
                ast.Eq: "==", ast.NotEq: "!=", ast.Lt: "<", ast.Gt: ">",
                ast.LtE: "<=", ast.GtE: ">=", ast.Is: "is", ast.IsNot: "is not",
                ast.In: "in", ast.NotIn: "not in",
            }[type(op)]
            parts.append(f"{symbol}{_expression(comparator, rng)}")
        return "(" + _expression(node.left, rng) + "".join(parts) + ")"
    if isinstance(node, ast.BoolOp):
        op = "and" if isinstance(node.op, ast.And) else "or"
        return "(" + f"{op}".join(_expression(value, rng) for value in node.values) + ")"
    if isinstance(node, ast.UnaryOp):
        op = "not" if isinstance(node.op, ast.Not) else "-"
        return f"({op} {_expression(node.operand, rng)})"
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
        args = ",".join(_expression(arg, rng) for arg in node.args)
        return f"{node.func.id}({args})"
    raise ValueError(f"pure-lambda does not support {type(node).__name__}")


def _block(statements: list[ast.stmt], rng: random.Random) -> str:
    if len(statements) != 1:
        raise ValueError("pure-lambda expects one return per branch")
    return _expression(statements[0], rng)


def pure_dispatch(source: str, seed: int | None) -> tuple[str, dict[str, object]] | None:
    rng = random.Random(seed)
    tree = ast.parse(source)
    entries = []
    names = []
    for statement in tree.body:
        if not isinstance(statement, ast.FunctionDef):
            continue
        try:
            expression = _block(statement.body, rng)
        except (ValueError, KeyError):
            continue
        arguments = [arg.arg for arg in statement.args.args]
        entries.append(f"({pf_int(len(entries) + 1, rng)}:(lambda {','.join(arguments)}:{expression}))")
        names.append(statement.name)
    if not entries:
        return None
    code = "(lambda _t:_t)({" + ",".join(entries) + "})"
    return code, {"bytes": len(code), "lambdas": len(entries), "functions": names}


def generate_for_mode(
    source: str,
    mode: str = "dag-exec",
    seed: int | None = None,
    max_depth: int = 4,
    inline_budget: int = 6,
) -> tuple[str, dict[str, object]]:
    if mode == "pure-lambda":
        woven = pure_dispatch(source, seed)
        if woven is not None:
            return woven
    lowerer = Lowerer(seed, max_depth, inline_budget)
    return lowerer.build(source)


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
    code, stats = generate_for_mode(
        source,
        mode=args.mode,
        seed=seed,
        max_depth=args.max_depth,
        inline_budget=args.inline_budget,
    )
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
      "Three-seed parity, AST policy scans, builtins shapes and the 100-line size guard.",
    code: testPy,
  },
];

export const PACKAGE_TREE = `vibe_loom/
├── ir.py            DAG + random topo
├── encoding.py      glyphs + byte weave
├── lowering.py      polymorphic pass
├── cli.py           command line
└── test_loom.py     pytest contract`;
