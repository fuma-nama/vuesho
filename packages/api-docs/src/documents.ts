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

type DocumentPageData = { title: string; description?: string; full: true };

type Config = { pageData: DocumentPageData & SourceConfig["pageData"]; metaData: MetaData };
type StaticSource = Extract<Source<Config>, { render: "static" }>;
type DynamicSource = Exclude<Source<Config>, { render: "static" } | { files: unknown[] }>;

interface DocumentPage<Doc, Props, Meta> extends EntryPage<Props, Meta> {
  name: string;
  id: string;
  document: Doc;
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

// The `data` of a page is sent to the browser as JSON, which leaves out a symbol key.
const pageKey = Symbol.for("vuesho:api-docs");

export function getDocumentPage<Doc, Props, Meta>(
  name: string,
  data: object,
): DocumentPage<Doc, Props, Meta> | undefined {
  const ref = (data as { [pageKey]?: DocumentPage<Doc, Props, Meta> })[pageKey];
  if (ref?.name === name) return ref;
}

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
  const localFiles = new Set<string>();
  const addLocalFile = (file: string) => void localFiles.add(file);

  const input = typeof config.input === "function" ? config.input(addLocalFile) : config.input;
  const entries = new Map<string, unknown>();

  if (Array.isArray(input)) {
    for (const entry of input) {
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
  const cacheOptions = { enabled: process.env.NODE_ENV !== "development" };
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

  function createPageFiles(id: string, document: Doc, list: PageEntry[]): SourceFile<Config>[] {
    const files: SourceFile<Config>[] = [];

    // A generated page has no translations, so every language shares the files, with the locale `$`.
    (function scan(list: PageEntry[]) {
      for (const entry of list) {
        if ("entries" in entry) {
          scan(entry.entries);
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
    })(list);

    return files;
  }

  function createMetaFiles(documents: PageEntry[][], options: Options): SourceFile<Config>[] {
    const { meta = false } = options;
    if (!meta) return [];

    const { folderStyle = "folder" } = typeof meta === "object" ? meta : {};
    const folders = new Map<string, { group?: PageEntry; entries: Map<string, PageEntry> }>();

    function scan(list: PageEntry[], group?: PageEntry) {
      const dir = group?.path ?? "";
      let folder = folders.get(dir);
      if (!folder) {
        folder = { group, entries: new Map() };
        folders.set(dir, folder);
      }

      for (const entry of list) {
        if (!folder.entries.has(entry.path)) folder.entries.set(entry.path, entry);
        if ("entries" in entry) scan(entry.entries, entry);
      }
    }

    for (const list of documents) scan(list);

    const files: SourceFile<Config>[] = [];
    for (const [dir, { group, entries }] of folders) {
      const pages: string[] = [];
      for (const entry of entries.values()) {
        const relativePath = dir ? entry.path.slice(dir.length + 1) : entry.path;
        if (entry.type !== "group") pages.push(relativePath.replace(/\.[^./]*$/, ""));
        else if (folderStyle === "folder") pages.push(relativePath);
        else pages.push(`---${entry.info.title}---`, `...${relativePath}`);
      }
      if (pages.length === 0) continue;

      files.push({
        type: "meta",
        path: dir ? `${dir}/meta.json` : "meta.json",
        data: { title: group?.info.title, description: group?.info.description, pages },
        locale: "$",
      });
    }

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
          const documents: PageEntry[][] = [];
          const files: SourceFile<Config>[] = [];
          for (const [id, document] of Object.entries(await getAll())) {
            const list = config.entries(id, document, options);
            documents.push(list);
            files.push(...createPageFiles(id, document, list));
          }

          files.push(...createMetaFiles(documents, options));
          return files;
        },
      };
    },
    dynamicSource({ staleTime, ...rest } = {} as Options) {
      const options = rest as Options;
      const last = new Map<
        string,
        { key: string; entries: PageEntry[]; files: SourceFile<Config>[] }
      >();

      return {
        baseDir: options.baseDir,
        staleTime,
        async files() {
          loaded = createCache(cacheOptions);
          loadedAll = createCache(cacheOptions);
          const documents: PageEntry[][] = [];
          const files: SourceFile<Config>[] = [];
          for (const [id, doc] of Object.entries(await getAll())) {
            const text = key(doc);
            let read = last.get(id);
            if (read?.key !== text) {
              const list = config.entries(id, doc, options);
              read = { key: text, entries: list, files: createPageFiles(id, doc, list) };
              last.set(id, read);
            }
            documents.push(read.entries);
            files.push(...read.files);
          }

          files.push(...createMetaFiles(documents, options));
          return files;
        },
      };
    },
  };
}
