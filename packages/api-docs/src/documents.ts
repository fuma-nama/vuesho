// The documents of an integration, by their IDs, and their pages as content sources, from one descriptor of the
// integration: its entries and the page of each entry.
import {
  createCache,
  type MetaData,
  type Source,
  type SourceConfig,
  type SourceFile,
  VueshoError,
} from "vuesho/config";

type Awaitable<T> = T | Promise<T>;

type DocumentList<Input> =
  | string[]
  | Record<string, string | Input | (() => Awaitable<string | Input>)>;

/**
 * The documents of an integration, as a site lists them in `input`, or a function that gives them, called once with
 * `onRead`, which it calls with each local file it reads, like a config that lists the documents.
 */
export type DocumentInput<Input> =
  | DocumentList<Input>
  | ((onRead: (file: string) => void) => DocumentList<Input>);

export interface SourceOptions {
  /** The folder for the pages in the site's file tree, which sets their URLs. */
  baseDir?: string;
  /** Generates meta files. */
  meta?: boolean | { folderStyle?: "folder" | "separator" };
}

export interface DynamicSourceOptions {
  /**
   * How long the server keeps the documents it read, in milliseconds. The first request after that reads them again,
   * and with 0 every request reads them.
   * @defaultValue until `revalidateLoader()`
   */
  staleTime?: number;
}

/** An entry of the pages of a document: a page, or a folder of entries. */
export type PageEntry =
  | { type: "group"; path: string; info: EntryInfo; entries: PageEntry[] }
  | { type: string; path: string; info: EntryInfo };

interface EntryInfo {
  title: string;
  description?: string;
  deprecated?: boolean;
}

/** The page of an entry. */
export interface EntryPage<Props, Meta> {
  /** The props of the body of the page. */
  props: Props;
  /** What the badge of the page in the page tree shows, like the method of an operation. */
  meta: Meta;
}

/** What an integration gives `createAPIDocuments()`. */
export interface APIDocumentsConfig<Input, Doc, Options, Entry extends PageEntry, Props, Meta> {
  /**
   * The name of the integration, like `openapi`, which `apiDocumentsPlugin()` takes too: the plugin of that name renders
   * the pages, with the body of that type, and serves the documents under `/_<name>/`.
   */
  name: string;
  /** Names a document in errors, like "OpenAPI document". */
  kind: string;
  /**
   * A record of IDs to file paths, URLs, documents or functions that give one, or a list of file paths and URLs, whose
   * IDs are the names of their files or the last segments of their URLs, without the extension. A function gives them
   * when the documents are created, and calls `onRead` with each local file it reads.
   */
  input: DocumentInput<Input>;
  /**
   * Loads the document of an ID from a file path, a URL, or a value of the record, and calls `onRead` with each local
   * file that it reads, which a built server reads again.
   */
  load: (input: string | Input, id: string, onRead: (file: string) => void) => Promise<Doc>;
  /**
   * Completes the documents once they have loaded together, when one depends on the others, like the examples of
   * GraphQL, which belong to the schemas they are valid in. With it, a document loads with all the others.
   */
  all?: (
    documents: Record<string, Doc>,
    onRead: (file: string) => void,
  ) => Promise<Record<string, Doc>>;
  /** A text that changes with the document, its JSON by default. A dynamic source keeps a document while it's the same. */
  key?: (doc: Doc) => string;
  /** The entries of the pages of a document, as `options` arrange them. */
  entries: (id: string, document: Doc, options: Options) => Entry[];
  /**
   * The page of an entry. The description of the entry is the description of the page, and a page of several items
   * decides whether its body shows those of its items.
   */
  page: (entry: Exclude<Entry, { type: "group" }>, ctx: { id: string }) => EntryPage<Props, Meta>;
}

/** The data of a page of the sources, which the browser receives as JSON. */
type DocumentPageData = { title: string; description?: string; full: true };

type Config = { pageData: DocumentPageData & SourceConfig["pageData"]; metaData: MetaData };
type StaticSource = Extract<Source<Config>, { render: "static" }>;
type DynamicSource = Exclude<Source<Config>, { render: "static" } | { files: unknown[] }>;

/** What the plugin reads of a page of the sources of the documents. */
interface DocumentPage<Doc, Props, Meta> extends EntryPage<Props, Meta> {
  /** The name of the integration. */
  name: string;
  id: string;
  document: Doc;
  /** The local files that the documents of the integration were read from, which a built server reads again. */
  files: ReadonlySet<string>;
}

/** The documents of an integration, with the sources of their pages. */
export interface APIDocuments<Doc, Options> {
  /** The IDs of the documents of `input`. */
  readonly ids: readonly string[];
  /**
   * Loads a document by its ID, once, and again after a dynamic source of the documents reads its files again. A failed
   * load is tried again on the next call. In development, each call loads it again.
   */
  get(id: string): Promise<Doc>;
  /** Loads every document, by ID, as `get()` does. */
  getAll(): Promise<Record<string, Doc>>;
  /** Gives the pages of the documents, read when the site starts, which the build generates. */
  staticSource(options?: Options): StaticSource;
  /**
   * Gives the pages of the documents, read on the server, which render on demand. The documents are read again once the
   * pages are stale, after `staleTime` or `revalidateLoader()`.
   */
  dynamicSource(options?: Options & DynamicSourceOptions): DynamicSource;
}

/** The key on `page.data` of what the plugin reads of a page, which a symbol keeps out of the JSON the browser gets. */
const pageKey = Symbol.for("vuesho:api-docs");

/** What the plugin of the integration `name` reads of a page of its sources, or `undefined` for another page. */
export function getDocumentPage<Doc, Props, Meta>(
  name: string,
  data: object,
): DocumentPage<Doc, Props, Meta> | undefined {
  const ref = (data as { [pageKey]?: DocumentPage<Doc, Props, Meta> })[pageKey];
  if (ref?.name === name) return ref;
}

/** An ID has only the characters that a segment of a URL keeps unescaped. */
const isUrlSafe = (id: string) => /^[\w.~-]+$/.test(id) && id !== "." && id !== "..";

/**
 * Creates the documents of an integration from the `input` of a site, and the sources of their pages. The static sources
 * load the documents once each time the site starts, and a dynamic one again each time it reads its files, once its
 * pages are stale. An ID that isn't URL-safe, or two documents of one ID, fail.
 */
export function createAPIDocuments<
  Input,
  Doc,
  Options extends SourceOptions,
  Entry extends PageEntry = PageEntry,
  Props = unknown,
  Meta extends object = object,
>(config: APIDocumentsConfig<Input, Doc, Options, Entry, Props, Meta>): APIDocuments<Doc, Options> {
  const { name, kind, load, all, key = (doc) => JSON.stringify(doc) } = config;
  /** The local files that the documents were read from, which the plugin names in `serverFiles`. */
  const localFiles = new Set<string>();
  const addLocalFile = (file: string) => void localFiles.add(file);

  const input = typeof config.input === "function" ? config.input(addLocalFile) : config.input;
  const entries = new Map<string, unknown>();

  if (Array.isArray(input)) {
    for (const entry of input) {
      // The ID of a document is the name of its file, or of the path of its URL, without the extension.
      const url = URL.parse(entry);
      const file = url && /^https?:$/.test(url.protocol) ? url.pathname : entry;
      const id = (file.split(/[/\\]/).filter(Boolean).at(-1) ?? "").replace(/(.)\.[^.]*$/, "$1");

      const other = entries.get(id);
      if (!isUrlSafe(id)) {
        throw new VueshoError(
          `The ${kind} "${entry}" of \`input\` has the ID "${id}", which isn't URL-safe: give it an ID in a record, like \`input: { api: ${JSON.stringify(entry)} }\`.`,
        );
      }
      if (other !== undefined) {
        throw new VueshoError(
          `The ${kind}s "${other as string}" and "${entry}" of \`input\` both have the ID "${id}": give each an ID in a record, like \`input: { a: ${JSON.stringify(other)}, b: ${JSON.stringify(entry)} }\`.`,
        );
      }

      entries.set(id, entry);
    }
  } else {
    for (const [id, value] of Object.entries(input)) {
      if (!isUrlSafe(id)) {
        throw new VueshoError(
          `The ${kind} "${id}" of \`input\` has an ID that isn't URL-safe: name it with letters, digits, "-", "_", "." and "~".`,
        );
      }
      entries.set(id, value);
    }
  }

  const ids = [...entries.keys()];
  // Development reads an edited document again, so a `get()` after the edit gives it.
  const cacheOptions = { enabled: process.env.NODE_ENV !== "development" };
  /**
   * The documents loaded so far, by ID, and all of them when `all` completes them, as `docCache` of Fumadocs'
   * `createOpenAPI()`. A dynamic source makes new caches each time it reads its files again.
   */
  let loaded = createCache<Promise<Doc>>(cacheOptions);
  let loadedAll = createCache<Promise<Record<string, Doc>>>(cacheOptions);

  async function readDocument(id: string): Promise<Doc> {
    const value = entries.get(id);
    const resolved =
      typeof value === "function" ? await (value as () => Awaitable<Input>)() : value;

    return load(resolved as string | Input, id, addLocalFile);
  }

  async function readAll(): Promise<Record<string, Doc>> {
    const read = await Promise.all(ids.map(async (id) => [id, await readDocument(id)] as const));
    const docs = Object.fromEntries(read);

    return all ? all(docs, addLocalFile) : docs;
  }

  /** The documents loaded once, together when `all` completes them. A failed load is tried again on the next call. */
  function getAll(): Promise<Record<string, Doc>> {
    if (!all) {
      return Promise.all(ids.map(async (id) => [id, await get(id)] as const)).then(
        Object.fromEntries,
      );
    }

    return loadedAll([], readAll);
  }

  function get(id: string): Promise<Doc> {
    if (!entries.has(id)) {
      return Promise.reject(
        new VueshoError(
          `The ${kind} "${id}" isn't in \`input\`, and only the documents of \`input\` load.`,
        ),
      );
    }
    if (all) return getAll().then((docs) => docs[id]!);

    return loaded([id], () => readDocument(id));
  }

  /** The files of the pages of a document, each folder with its meta file after its pages. */
  function createFiles(id: string, document: Doc, options: Options): SourceFile<Config>[] {
    const { meta = false } = options;
    const { folderStyle = "folder" } = typeof meta === "object" ? meta : {};
    const files: SourceFile<Config>[] = [];

    // A generated page has no translations, so every language shares the files, with the locale `$`.
    (function scan(list: PageEntry[], parent?: PageEntry) {
      for (const entry of list) {
        if ("entries" in entry) {
          scan(entry.entries, entry);
          continue;
        }

        const data: DocumentPageData = {
          title: entry.info.title,
          description: entry.info.description,
          full: true,
        };
        const ref: DocumentPage<Doc, Props, Meta> = {
          name,
          id,
          document,
          files: localFiles,
          ...config.page(entry as never, { id }),
        };
        const pageData = { ...data, [pageKey]: ref };
        files.push({ type: "page", path: entry.path, data: pageData, locale: "$" });
      }
      if (!meta) return;

      // The `pages` of the meta file in the folder of `parent`.
      const pages: string[] = [];
      for (const entry of list) {
        const relativePath = parent ? entry.path.slice(parent.path.length + 1) : entry.path;
        if (entry.type !== "group") pages.push(relativePath.replace(/\.[^./]*$/, ""));
        else if (folderStyle === "folder") pages.push(relativePath);
        else pages.push(`---${entry.info.title}---`, `...${relativePath}`);
      }
      if (pages.length === 0) return;

      files.push({
        type: "meta",
        path: parent ? `${parent.path}/meta.json` : "meta.json",
        data: { title: parent?.info.title, description: parent?.info.description, pages },
        locale: "$",
      });
    })(config.entries(id, document, options));

    return files;
  }

  return {
    ids,
    get,
    getAll,
    staticSource(options = {} as Options) {
      return {
        baseDir: options.baseDir,
        render: "static",
        async files() {
          const docs = Object.entries(await getAll());
          return docs.flatMap(([id, document]) => createFiles(id, document, options));
        },
      };
    },
    dynamicSource({ staleTime, ...rest } = {} as Options) {
      const options = rest as Options;
      /** The files of the last read of each document, which it keeps while the document is the same. */
      const last = new Map<string, { key: string; files: SourceFile<Config>[] }>();

      return {
        baseDir: options.baseDir,
        staleTime,
        // Each read, after `staleTime` or `revalidateLoader()`, loads the documents again, which `get()` gives too.
        async files() {
          loaded = createCache(cacheOptions);
          loadedAll = createCache(cacheOptions);
          const files: SourceFile<Config>[] = [];
          for (const [id, doc] of Object.entries(await getAll())) {
            const text = key(doc);
            let read = last.get(id);
            if (read?.key !== text) {
              read = { key: text, files: createFiles(id, doc, options) };
              last.set(id, read);
            }
            files.push(...read.files);
          }

          return files;
        },
      };
    },
  };
}
