import MarkdownIt from "markdown-it";

let codeBlockParser: InstanceType<typeof MarkdownIt> | undefined;

const AUTOLINK = /<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/y;
const BACKTICKS = /`+/y;

function getCodeBlockLines(markdown: string): Set<number> {
  const lines = new Set<number>();
  for (const token of (codeBlockParser ??= new MarkdownIt({ html: false })).parse(markdown, {})) {
    if ((token.type !== "fence" && token.type !== "code_block") || !token.map) continue;
    for (let line = token.map[0]; line < token.map[1]; line++) lines.add(line);
  }

  return lines;
}

function findCodeSpanEnd(text: string, start: number): number {
  BACKTICKS.lastIndex = start;
  const opening = BACKTICKS.exec(text)![0];
  const runs = /`+/g;
  runs.lastIndex = start + opening.length;
  for (let match = runs.exec(text); match; match = runs.exec(text)) {
    if (match[0].length === opening.length) return match.index + opening.length;
  }

  return start + opening.length;
}

function escapeTagsOutsideCode(text: string): string {
  let escaped = "";
  let i = 0;
  while (i < text.length) {
    const char = text[i]!;
    if (char === "\\") {
      escaped += text.slice(i, i + 2);
      i += 2;
    } else if (char === "`") {
      const end = findCodeSpanEnd(text, i);
      escaped += text.slice(i, end);
      i = end;
    } else if (char === "<") {
      AUTOLINK.lastIndex = i;
      const link = AUTOLINK.exec(text)?.[0];
      escaped += link ?? "\\<";
      i += link?.length ?? 1;
    } else {
      escaped += char;
      i++;
    }
  }

  return escaped;
}

export function escapeDocstring(markdown: string): string {
  const codeBlockLines = getCodeBlockLines(markdown);
  const out: string[] = [];
  let textLines: string[] = [];
  const flushText = () => {
    if (textLines.length === 0) return;

    out.push(escapeTagsOutsideCode(textLines.join("\n")));
    textLines = [];
  };

  for (const [i, line] of markdown.split("\n").entries()) {
    if (!codeBlockLines.has(i)) {
      textLines.push(line);
      continue;
    }

    flushText();
    out.push(line);
  }
  flushText();

  return out.join("\n");
}

// An HTML block of Markdown starts only when its opening tag is on one line.
export const escapeAttribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");
