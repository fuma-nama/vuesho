import MarkdownIt from "markdown-it";

// Finds the code blocks of a docstring. Its HTML is text, so the parser reads no HTML.
let codeBlockParser: InstanceType<typeof MarkdownIt> | undefined;

// The patterns are sticky, so each reads at its `lastIndex` in the text, rather than in a copy of the rest of it.
/** A URL in angle brackets, which Markdown links: CommonMark's autolink without the address of an email. */
const AUTOLINK = /<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/y;
/** A run of backticks. */
const BACKTICKS = /`+/y;

/**
 * The Markdown of a docstring as text of a page, which renders with HTML for its components: outside its code, `\<`
 * writes `<`, so a docstring has no tag, as `fumadocs-python` keeps docstrings as text.
 */
export function escapeDocstring(markdown: string): string {
  const lines = markdown.split("\n");
  const code = new Set<number>();
  for (const token of (codeBlockParser ??= new MarkdownIt({ html: false })).parse(markdown, {})) {
    if ((token.type !== "fence" && token.type !== "code_block") || !token.map) continue;
    for (let line = token.map[0]; line < token.map[1]; line++) code.add(line);
  }

  // The lines between code blocks are escaped together, since a code span can cross a line.
  const out: string[] = [];
  let text: string[] = [];
  const flush = () => {
    if (text.length === 0) return;

    // The `<` of the text is escaped outside its code spans, escapes and autolinks.
    const value = text.join("\n");
    let escaped = "";
    let i = 0;
    while (i < value.length) {
      const char = value[i]!;
      if (char === "\\") {
        // An escape stays as written.
        escaped += value.slice(i, i + 2);
        i += 2;
      } else if (char === "`") {
        // A code span is a run of backticks closed by a run of the same length, and backticks without one are text.
        BACKTICKS.lastIndex = i;
        const run = BACKTICKS.exec(value)![0];
        const runs = /`+/g;
        runs.lastIndex = i + run.length;
        let end = -1;
        for (let match = runs.exec(value); match; match = runs.exec(value)) {
          if (match[0].length !== run.length) continue;
          end = match.index;
          break;
        }
        const next = end === -1 ? i + run.length : end + run.length;
        escaped += value.slice(i, next);
        i = next;
      } else if (char === "<") {
        AUTOLINK.lastIndex = i;
        const link = AUTOLINK.exec(value)?.[0];
        escaped += link ?? "\\<";
        i += link?.length ?? 1;
      } else {
        escaped += char;
        i++;
      }
    }

    out.push(escaped);
    text = [];
  };

  for (const [i, line] of lines.entries()) {
    if (!code.has(i)) {
      text.push(line);
      continue;
    }

    flush();
    out.push(line);
  }
  flush();

  return out.join("\n");
}

/**
 * Writes a value as the value of an attribute in double quotes, on the line of its tag, which a block of HTML of
 * Markdown starts with.
 */
export const escapeAttribute = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/\n/g, "&#10;");
