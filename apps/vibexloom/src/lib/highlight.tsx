import type { ReactNode } from "react";

const TOKEN_PATTERN =
  /(#[^\n]*)|(f?"(?:\\.|[^"\\])*"|f?'(?:\\.|[^'\\])*')|(\b\d+(?:\.\d+)?\b)|(\b(?:lambda|if|else|elif|for|in|and|or|not|is|None|True|False|def|return|while|class|from|as|with|yield|async|await|try|except|raise|pass|continue|break|global|nonlocal)\b)|(\b(?:getattr|hasattr|globals|bytes|enumerate|chr|str|len|print|range|zip|int|dict|setattr|format|hex|repr|vars|map|list|tuple)\b)|([A-Za-z_]\w*)|([()[\]{}.,:;=+\-*/%<>!&|^~]+)/g;

const CLASSES = {
  comment: "text-[#66735f] italic",
  string: "text-[#bcdc92]",
  number: "text-[#e2ff88]",
  keyword: "text-[#f0a08b]",
  builtin: "text-[#9cc6e4]",
  ident: "text-[#d7e0d0]",
  punctuation: "text-[#7f8b78]",
};

export function highlightPython(line: string): ReactNode[] {
  if (!line) return [" "];
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const pattern = new RegExp(TOKEN_PATTERN.source, "g");
  let key = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    let className = "";
    if (match[1]) className = CLASSES.comment;
    else if (match[2]) className = CLASSES.string;
    else if (match[3]) className = CLASSES.number;
    else if (match[4]) className = CLASSES.keyword;
    else if (match[5]) className = CLASSES.builtin;
    else if (match[6]) className = CLASSES.ident;
    else if (match[7]) className = CLASSES.punctuation;
    nodes.push(
      <span key={`t-${key}`} className={className}>
        {match[0]}
      </span>,
    );
    key += 1;
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < line.length) nodes.push(line.slice(lastIndex));
  return nodes;
}
