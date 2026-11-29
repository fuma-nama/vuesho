import { slug as githubSlug } from "github-slugger";

export type Slug = (text: string) => string;

/**
 * A heading: its text, the parts of a text with values, or a custom id. A text is slugged as it is, as `flattenNode` of
 * Fumadocs gives it, and the parts are trimmed, as `createHeadingIds()` trims them, since a value that renders nothing
 * leaves the space around it.
 */
export type HeadingEntry = string | string[] | { id: string };

/** The ids of the headings that render, unique as GitHub's slugger makes them, a custom id counted too. */
export function computeHeadingIds(entries: HeadingEntry[], slug: Slug = githubSlug): string[] {
  const counts = new Map<string, number>();
  const makeUnique = (base: string) => {
    let id = base;
    while (counts.has(id)) {
      const count = counts.get(base)! + 1;
      counts.set(base, count);
      id = `${base}-${count}`;
    }

    counts.set(id, 0);
    return id;
  };

  return entries.map((entry) => {
    if (typeof entry === "string") return makeUnique(slug(entry));

    if (!Array.isArray(entry)) {
      // A custom id is kept as written, and counts for the ids slugged after it.
      makeUnique(slug(entry.id));
      return entry.id;
    }

    return makeUnique(slug(entry.join("").trim()));
  });
}
