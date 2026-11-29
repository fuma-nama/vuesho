// Fills the collection of a language, in the shape that `typesense-fumadocs-adapter` gives it, the adapter that the
// Typesense page of Fumadocs installs: the same records, schema and search, so a collection that the adapter filled
// works too. The adapter isn't bundled: it requires React and fumadocs-ui, and ships no license text.
import type { Client } from "typesense";
import type { SearchIndex } from "vuesho/search";

/**
 * A record of the collection: a heading or a text of a page, or its description, in the shape of
 * `typesense-fumadocs-adapter`, the adapter that the Typesense page of Fumadocs installs.
 */
export interface TypesenseRecord {
  objectID: string;
  /** The id of the page, which the search groups the records by. */
  page_id: string;
  title: string;
  /** The title of the page, which the first record of the page holds, so a search matches a page by its title. */
  searchable_title?: string;
  url: string;
  breadcrumbs?: string[];
  tag?: string[];
  /** The heading the record is under. */
  section?: string;
  /** The id of that heading. */
  section_id?: string;
  content: string;
  /** The table of a table row, unique in its page. */
  table?: string;
}

/**
 * The records of a page: its description, then each text with the heading it is under, each heading before its first
 * text, and the headings without text. The first record holds the title of the page. The other fields of the index,
 * which `buildIndex` adds, are in every record.
 */
export function toRecords(index: SearchIndex): TypesenseRecord[] {
  const { id, title, description, breadcrumbs, url, structuredData, tag, ...extra } = index;
  const { headings, contents } = structuredData;
  const records: TypesenseRecord[] = [];
  const add = (
    section: string | undefined,
    sectionId: string | undefined,
    content: string,
    table?: string,
  ) => {
    const record: TypesenseRecord = {
      objectID: `${id}-${records.length}`,
      page_id: id,
      title,
      url,
      breadcrumbs,
      tag: tag === undefined ? undefined : [tag].flat(),
      section,
      section_id: section === undefined ? undefined : sectionId,
      content,
      table: table || undefined,
      ...extra,
    };

    // The first record holds the title of the page, so a search matches a page by its title.
    if (records.length === 0) record.searchable_title = title;
    records.push(record);
  };

  if (description) add(undefined, undefined, description);

  const headingsById = new Map<string, (typeof headings)[number]>();
  for (const heading of headings)
    if (!headingsById.has(heading.id)) headingsById.set(heading.id, heading);

  const added = new Set<string>();
  for (const item of contents) {
    const heading = item.heading ? headingsById.get(item.heading) : undefined;
    if (heading && !added.has(heading.id)) {
      added.add(heading.id);
      add(heading.content, heading.id, heading.content);
    }
    add(heading?.content, heading?.id, item.content, item.table);
  }

  for (const heading of headings) {
    if (!added.has(heading.id)) add(heading.content, heading.id, heading.content);
  }

  return records;
}

/**
 * Replaces the collection that the alias `name` points at, as the adapter does: it fills a new collection, keeps the
 * synonyms and curations of the old one, points the alias at the new one and deletes the old one, so the search never
 * sees a collection half filled.
 */
export async function replaceCollection(
  client: Client,
  { name, locale, records }: { name: string; locale: string; records: TypesenseRecord[] },
): Promise<void> {
  const previousName = await client
    .aliases(name)
    .retrieve()
    .then(
      (alias) => alias.collection_name,
      (error: unknown) => {
        // A missing alias answers 404.
        if ((error as { httpStatus?: number }).httpStatus === 404) return undefined;
        throw error;
      },
    );
  const previous = previousName ? await client.collections(previousName).retrieve() : undefined;

  // Typesense 30 keeps synonyms and curations in sets that a collection links by name, and older versions in the
  // collection itself.
  const { version } = await client.debug.retrieve();
  const usesSets = version === "nightly" || Number.parseInt(version, 10) >= 30;

  const collection = `${name}_${Date.now()}`;
  await client.collections().create({
    name: collection,
    // The fields of the adapter, with `tag` a list and `table` stored.
    fields: [
      { name: "page_id", type: "string", facet: true },
      { name: "objectID", type: "string", index: false },
      { name: "title", type: "string", index: false },
      { name: "searchable_title", type: "string", optional: true, locale },
      { name: "content", type: "string", locale },
      { name: "section", type: "string", optional: true, index: false },
      { name: "breadcrumbs", type: "string[]", optional: true, index: false },
      { name: "url", type: "string", index: false },
      { name: "tag", type: "string[]", facet: true, optional: true },
      { name: "section_id", type: "string", optional: true, index: false },
      { name: "table", type: "string", optional: true, index: false },
    ],
    token_separators: ["_", "-"],
    ...(usesSets &&
      previous && { synonym_sets: previous.synonym_sets, curation_sets: previous.curation_sets }),
  });

  if (previous && !usesSets) {
    const { synonyms } = await client.collections(previous.name).synonyms().retrieve();
    for (const { id, ...synonym } of synonyms) {
      await client.collections(collection).synonyms().upsert(id, synonym);
    }

    const { overrides } = await client.collections(previous.name).overrides().retrieve();
    for (const { id, ...override } of overrides) {
      await client.collections(collection).overrides().upsert(id, override);
    }
  }

  // In batches, as the adapter imports them, so each request ends within the timeout of the client.
  for (let i = 0; i < records.length; i += 50) {
    await client
      .collections(collection)
      .documents()
      .import(records.slice(i, i + 50), { action: "create" });
  }

  await client.aliases().upsert(name, { collection_name: collection });
  if (previousName) await client.collections(previousName).delete();
}
