/** A value of the `md` tag. `null`, `undefined` and `false` write nothing. */
export type MarkdownValue =
  | string
  | number
  | null
  | undefined
  | false
  | MarkdownValue[]
  | Promise<string | number | null | undefined | false | readonly unknown[]>;

/** A template tag that awaits its values and joins them into Markdown. */
type MarkdownTag = (strings: TemplateStringsArray, ...values: MarkdownValue[]) => Promise<string>;

/** Stands in for the values while the template is dedented, so a line that holds only a value counts as content. */
const PLACEHOLDER = "\0";

async function resolveText(value: unknown): Promise<string> {
  const resolved = await value;
  if (resolved === null || resolved === undefined || resolved === false) return "";
  if (Array.isArray(resolved)) return (await Promise.all(resolved.map(resolveText))).join("");
  return String(resolved);
}

export function prefixLines(text: string, prefix: string): string {
  const empty = prefix.trimEnd();
  return text.replace(/^.*$/gm, (line) => (line.length === 0 ? empty : prefix + line));
}

/** The longest run of backticks in a text, which a delimiter of code must be longer than. */
function findLongestTicks(text: string): number {
  let longest = 0;
  for (const run of text.match(/`+/g) ?? []) longest = Math.max(longest, run.length);

  return longest;
}

/**
 * Writes Markdown from a template, for the `markdown` option of a component. `md.linePrefix(prefix)` and
 * `md.indent(size)` write the content as a block, `md.fence(code, lang)` writes a code block, `md.code(text)` inline
 * code, `md.table(rows)` a table, and `md.escape(text)` writes text whose characters Markdown would read as syntax.
 */
export const md: MarkdownTag & {
  linePrefix(prefix: string): MarkdownTag;
  indent(size?: number): MarkdownTag;
  fence(code: string, lang?: string): string;
  code(text: string): string;
  table(rows: readonly (readonly string[])[]): string;
  escape(text: string): string;
} = Object.assign(
  async function md(strings: TemplateStringsArray, ...values: MarkdownValue[]): Promise<string> {
    // The template is dedented: its first line and its last when blank go, and the indent its lines share.
    let parts: readonly string[] = strings;
    const lines = strings.join(PLACEHOLDER).split("\n");

    if (lines.length > 1) {
      if (!lines[0]!.trim()) lines.shift();

      const last = lines.at(-1)!;
      if (lines.length > 1 && last.length > 0 && !last.trim()) lines.pop();

      let indent = Infinity;

      for (const line of lines) {
        if (line.trim()) indent = Math.min(indent, /^[ \t]*/.exec(line)![0].length);
      }

      const out = lines.map((line) =>
        indent === Infinity ? line : line.slice(Math.min(indent, line.length)),
      );

      parts = out.join("\n").split(PLACEHOLDER);
    }

    const resolved = await Promise.all(values.map(resolveText));
    let out = parts[0]!;
    for (let i = 0; i < resolved.length; i++) out += resolved[i]! + parts[i + 1]!;

    return out;
  },
  {
    linePrefix(prefix: string): MarkdownTag {
      return async (strings, ...values) => {
        const value = (await md(strings, ...values)).trim();
        return value ? `\n${prefixLines(value, prefix)}\n\n` : "";
      };
    },
    indent(size = 2): MarkdownTag {
      return md.linePrefix(" ".repeat(size));
    },
    fence(code: string, lang = ""): string {
      const value = code.replace(/\n$/, "");
      const fence = "`".repeat(Math.max(3, findLongestTicks(value) + 1));

      return `\n${fence}${lang}\n${value}\n${fence}\n\n`;
    },
    code(text: string): string {
      const fence = "`".repeat(findLongestTicks(text) + 1);
      // A space on each side keeps a backtick at an end of the code apart from the delimiter.
      return /^`|`$/.test(text) ? `${fence} ${text} ${fence}` : `${fence}${text}${fence}`;
    },
    table(rows: readonly (readonly string[])[]): string {
      // A cell is one line, and a `|` ends it, in inline code too, unless it is escaped.
      const cells = rows.map((row) =>
        row.map((cell) =>
          cell.trim().replace(/\s*\n\s*|(?<!\\)\|/g, (match) => (match === "|" ? "\\|" : " ")),
        ),
      );

      const widths: number[] = [];

      for (const row of cells) {
        // The delimiter row needs three hyphens.
        for (const [i, cell] of row.entries()) widths[i] = Math.max(widths[i] ?? 3, cell.length);
      }

      const formatRow = (row: readonly string[]) =>
        `| ${widths.map((width, i) => (row[i] ?? "").padEnd(width)).join(" | ")} |`;

      const [head = [], ...body] = cells;
      const delimiter = formatRow(widths.map((width) => "-".repeat(width)));

      return `\n${[formatRow(head), delimiter, ...body.map(formatRow)].join("\n")}\n\n`;
    },
    escape(text: string): string {
      return text.replace(/([\\`*_[\]<>|~])/g, "\\$1");
    },
  },
);
