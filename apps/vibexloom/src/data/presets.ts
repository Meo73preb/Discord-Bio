import type { Mode } from "@/lib/types";

export interface PayloadPreset {
  id: string;
  name: string;
  file: string;
  description: string;
  tags: string[];
  suggestedMode?: Mode;
  source: string;
}

const scoreTriage = `def classify_score(score: int) -> str:
    if score >= 90:
        return "excellent"
    elif score >= 75:
        return "good"
    elif score >= 50:
        return "pass"
    return "retry"


def greet(name: str) -> str:
    if not name:
        return "Xin chào, người lạ!"
    return f"Xin chào, {name}!"


for score in (91, 78, 54, 12):
    print(classify_score(score))

print(greet("Linh"))
print(greet(""))
`;

const emptyEdges = `def initials(name):
    if name == "":
        return ""
    parts = name.split()
    return "".join(part[0] for part in parts).upper()


def slice_label(value, limit):
    if limit <= 0:
        return ""
    return value[:limit] or "—"


print(initials(""))
print(initials("Nguyễn Thị Linh"))
print(slice_label("", 3))
print(slice_label("Loom", 0))
`;

const loopWeave = `def weave(words):
    out = []
    for index, word in enumerate(words):
        out.append(f"{index}:{word.upper()}")
    return out


def scoreboard(rows):
    totals = {}
    for pair in zip(rows, range(len(rows))):
        name, index = pair
        totals[name] = index * len(name)
    return totals


def longest(words):
    best = ""
    cursor = 0
    while cursor < len(words):
        if len(words[cursor]) > len(best):
            best = words[cursor]
        cursor += 1
    return best


print(weave(["vibe", "loom", "python"]))
print(scoreboard(["an", "binh", "chi"]))
print(longest(["ngắn", "dài hơn", "một chuỗi rất dài"]))
`;

const stageFunctions = Array.from({ length: 12 }, (_, index) => {
  const even = index % 2 === 0;
  return `def stage_${index}(value: int) -> str:
    total = value + ${index + 1}
    if total % 2 == ${even ? 0 : 1}:
        return f"lane-${index}:{total}:even"
    elif total % 3 == 0:
        return ""
    return f"lane-${index}:{total}:odd"`;
}).join("\n\n");

const stressFixture = `# 100-line stress fixture: branchy defs, loops, Unicode, empty strings.
# The weave must stay bounded: no exponential inline, no recursive blow-up.

${stageFunctions}


def collect(limit: int = 12) -> list:
    rows = []
    for index in range(limit):
        name = "stage_" + str(index)
        rows.append((name, index))
    return rows


def render(rows) -> str:
    label = ""
    for name, index in rows:
        if index % 2 == 0:
            label += f"{name}·{index};"
        else:
            label += f"{name}:"
    return label or ""


print(collect(12))
print(render(collect(6)))
print("")
print("Tiếng Việt: ⟨vibe × loom⟩")
`;

const pureLambda = `def classify(score):
    if score >= 90:
        return "excellent"
    elif score >= 75:
        return "good"
    return "retry"


def label(value):
    return value.upper()


def empty_or(value):
    if value == "":
        return ""
    if value is None:
        return "—"
    return value
`;

export const PAYLOAD_PRESETS: PayloadPreset[] = [
  {
    id: "score",
    name: "Score triage",
    file: "triage.py",
    description:
      "Branch matrix with Vietnamese greetings and a deliberate empty-string edge.",
    tags: ["if / elif / else", "Unicode", "empty string"],
    source: scoreTriage,
  },
  {
    id: "edges",
    name: "Empty edges",
    file: "edges.py",
    description:
      "Slicing, joins and identity checks that stress the smallest possible values.",
    tags: ["empty string", "slice", "Unicode"],
    source: emptyEdges,
  },
  {
    id: "loops",
    name: "Loop weave",
    file: "loops.py",
    description:
      "Three loop shapes — enumerate, range/len and zip — with mixed return paths.",
    tags: ["enumerate", "range / len", "zip"],
    source: loopWeave,
  },
  {
    id: "pure",
    name: "Pure dispatch",
    file: "dispatch.py",
    description:
      "Expression-returning functions only, ready for a no-exec lambda dispatch table.",
    tags: ["pure lambda", "no exec", "dispatch"],
    suggestedMode: "pure-lambda",
    source: pureLambda,
  },
  {
    id: "stress",
    name: "Stress · ~100 lines",
    file: "stress.py",
    description:
      "Twelve branching definitions plus loops and Unicode, used to prove the size guard.",
    tags: ["100 lines", "size guard", "parse budget"],
    source: stressFixture,
  },
];

export const DEFAULT_PRESET = PAYLOAD_PRESETS[0];

export { MODULE_FILES, PACKAGE_TREE } from "./modules";
export type { ModuleFile } from "./modules";
