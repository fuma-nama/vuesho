import { md } from "vuesho/client";
import type { DocEntry, GeneratedDoc } from "../generator";
import { parseTags } from "./tags";

export interface ReadEntry {
  entry: DocEntry;
  tags: ReturnType<typeof parseTags>;
}

export const readEntry = (entry: DocEntry): ReadEntry => ({ entry, tags: parseTags(entry.tags) });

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

function renderRow({ entry, tags }: ReadEntry, type: string): string[] {
  let description = entry.description.trim();
  if (tags.default) description += `${description ? " " : ""}Default: ${md.code(tags.default)}`;
  if (entry.deprecated) description = `**Deprecated.** ${description}`;

  return [md.code(`${entry.name}${entry.required ? "" : "?"}`), md.code(type), description];
}

export const renderSearchRow = (read: ReadEntry) =>
  md.table([renderRow(read, read.entry.simplifiedType)]).trim();
