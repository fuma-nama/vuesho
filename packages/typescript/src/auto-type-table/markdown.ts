import { md } from "vuesho/client";
import type { DocEntry, GeneratedDoc } from "../generator";
import { parseTags } from "./tags";

/** A text of JSDoc with each `{@link x}` written as `x`. */
export const stripLinks = (text: string) => text.replace(/{@link (?<link>[^}]*)}/g, "$1");

/** An entry with its tags and its description read, once for its node, its row and its search record. */
export interface ReadEntry {
  entry: DocEntry;
  tags: ReturnType<typeof parseTags>;
  description: string;
}

export const readEntry = (entry: DocEntry): ReadEntry => ({
  entry,
  tags: parseTags(entry.tags),
  description: stripLinks(entry.description),
});

/**
 * The Markdown of a table: a heading, unless `heading` is `false`, its description, and a table of its properties. It is
 * the Markdown of an `<auto-type-table>` in the Markdown of its page.
 */
export function typeTableToMarkdown(
  doc: GeneratedDoc,
  { heading = true } = {},
  entries: readonly ReadEntry[] = doc.entries.map(readEntry),
): string {
  let out = heading ? `### ${doc.name}\n\n` : "";
  if (doc.description) out += `${doc.description.trim()}\n\n`;

  const rows = [["Prop", "Type", "Description"]];
  for (const read of entries) rows.push(renderRow(read, read.entry.type));

  return out + md.table(rows).trim();
}

/** The row of an entry: the full type in Markdown, for agents, and the short one in search, as the table shows it. */
function renderRow({ entry, tags, description: written }: ReadEntry, type: string): string[] {
  let description = written.trim();
  if (tags.default) description += `${description ? " " : ""}Default: ${md.code(tags.default)}`;
  if (entry.deprecated) description = `**Deprecated.** ${description}`;

  return [md.code(`${entry.name}${entry.required ? "" : "?"}`), md.code(type), description];
}

/** The search record of an entry: its row, with the short type the table shows. */
export const renderSearchRow = (read: ReadEntry) =>
  md.table([renderRow(read, read.entry.simplifiedType)]).trim();
