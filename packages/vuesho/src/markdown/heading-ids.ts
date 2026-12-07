import { slug as githubSlug } from "github-slugger";

export type Slug = (text: string) => string;

export type HeadingEntry = string | string[] | { id: string };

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
      makeUnique(slug(entry.id));
      return entry.id;
    }

    return makeUnique(slug(entry.join("").trim()));
  });
}
