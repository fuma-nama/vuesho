import { getCollectionFiles } from "#vuesho/collections";
import type { MarkdownOptions } from "../markdown/compile";
import type { PageModule } from "../markdown/outputs-server";
import { moduleKey, type ModuleRef } from "../markdown/site";
import { VueshoError } from "../site/error";
import type {
  MetaData,
  SourceConfig,
  SourceFile,
  SourcePageData,
  StaticSource,
} from "../site/types";
import {
  validated,
  type CollectionSchema,
  type DefaultPageData,
  type StandardSchemaV1,
} from "./schema";

/** The options of the pages of a collection. */
export interface DocOptions<Schema extends StandardSchemaV1, LastModified extends boolean> {
  /** Patterns for the pages, from `dir`. `!` leaves files out. @defaultValue ["**\/*.md"] */
  files?: string[];
  /** The frontmatter schema: a Standard Schema, or a function of the file. @defaultValue the fields of `pageSchema` */
  schema?: CollectionSchema<Schema>;
  /**
   * How the pages compile, in place of `markdown` of the config, which it receives: spread it to build on it, like
   * `(site) => ({ ...site, imageSize: false })`. The plugins' Markdown extensions apply either way.
   *
   * @defaultValue `markdown` of the config
   */
  markdown?: (site: MarkdownOptions) => MarkdownOptions;
  /**
   * A folder of components of the pages, from the project root, like `src/components/content/`, whose components win over
   * the site's in the collection's pages.
   */
  components?: string;
  /** Sets `page.data.lastModified` to each file's last commit date. */
  lastModified?: LastModified;
}

/** The options of the meta files of `defineDocs()`. */
interface MetaOptions<Schema extends StandardSchemaV1> {
  /** Patterns of the meta files from `dir`. @defaultValue ["**\/meta{,.*}.{json,yaml,js,ts}"] */
  files?: string[];
  /** The schema of a meta file. @defaultValue the fields of `metaSchema` */
  schema?: CollectionSchema<Schema>;
}

/** The options of `defineDocs()`. */
export interface DocsOptions<
  Page extends StandardSchemaV1,
  Meta extends StandardSchemaV1,
  LastModified extends boolean,
> {
  /** The folder, from the project root. @defaultValue "content" */
  dir?: string;
  docs?: DocOptions<Page, LastModified>;
  meta?: MetaOptions<Meta>;
}

/** The files of a folder, validated by the schemas of its collection. */
export interface Collection<Config extends SourceConfig> {
  /** The files as a content source of `createSite()`, in the folder `baseDir` of its URLs when it is set. */
  toSource(options?: { baseDir?: string }): StaticSource<Config>;
}

export interface CollectionFiles {
  /** The folder by its id from the root, which starts the ids of its pages. */
  dir: string;
  absoluteDir: string;
  /** The query of the modules of its pages, which names the collection, like `collection=content`. */
  query: string;
  pages?: {
    data: Record<string, unknown>;
    load: Record<string, () => Promise<PageModule>>;
    lastModified?: Record<string, string>;
  };
  meta?: Record<string, unknown>;
}

/** The key of the data of a file of a dynamic path at each of its params, by their JSON. */
export const DATA_AT = "~at";

export function createCollection(read: () => CollectionFiles): Collection<SourceConfig> {
  let sourceFiles: SourceFile[] | undefined;

  return {
    toSource: ({ baseDir } = {}) => ({
      baseDir,
      get files() {
        if (sourceFiles) return sourceFiles;
        const { dir, absoluteDir, query, pages = { data: {}, load: {} }, meta = {} } = read();

        // A key of `import.meta.glob` is `./` and the path from the folder.
        const readEntry = (key: string, value: unknown) => {
          const { [DATA_AT]: table, ...own } = value as { [DATA_AT]?: Record<string, object> };
          const at = table
            ? (params: Record<string, string>) => table[JSON.stringify(params)] ?? own
            : undefined;

          return { path: key.slice(2), absolutePath: `${absoluteDir}/${key.slice(2)}`, own, at };
        };

        const files: SourceFile[] = [];

        for (const [key, value] of Object.entries(pages.data)) {
          const { path, absolutePath, own, at } = readEntry(key, value);
          const committed = pages.lastModified?.[key];
          const lastModified = committed === undefined ? undefined : new Date(committed);
          const ref: ModuleRef = {
            file: `${dir ? `${dir}/${path}` : path}?${query}`,
            load: pages.load[key]!,
          };

          // The build validated the frontmatter fields of the plugins with the collection's schema.
          const attachRef = (data: object) => {
            const attached = {
              ...data,
              ...(pages.lastModified && { lastModified }),
              [moduleKey]: ref,
            } as SourcePageData;
            validated.add(attached);
            return attached;
          };

          files.push({
            type: "page",
            path,
            absolutePath,
            data: attachRef(own),
            ...(at && { dataAt: (params: Record<string, string>) => attachRef(at(params)) }),
          });
        }

        for (const [key, value] of Object.entries(meta)) {
          const { path, absolutePath, own, at } = readEntry(key, value);
          files.push({
            type: "meta",
            path,
            absolutePath,
            data: own as MetaData,
            ...(at && { dataAt: (params: Record<string, string>) => at(params) as MetaData }),
          });
        }

        sourceFiles = files;
        return sourceFiles;
      },
    }),
  };
}

export type CollectionKind = "defineDocs" | "defineCollections";

type PageSchema = StandardSchemaV1<unknown, SourcePageData>;
type PageOutput<
  Schema extends PageSchema,
  LastModified extends boolean,
> = StandardSchemaV1.InferOutput<Schema> &
  (LastModified extends true ? { lastModified?: Date } : unknown);

/**
 * Creates a collection with the files that the build read for it, which `#vuesho/collections` gives by what tells it
 * from the others, the same in the build and on the server: its folder, its type and its patterns.
 */
function defineCollection(kind: CollectionKind, options: unknown): Collection<SourceConfig> {
  const own = (options ?? {}) as DocsOptions<StandardSchemaV1, StandardSchemaV1, boolean> & {
    type?: string;
    files?: string[];
  };
  const patterns = kind === "defineDocs" ? [own.docs?.files, own.meta?.files] : [own.files];
  const signature = JSON.stringify([kind, own.type, own.dir, ...patterns]);
  const read = getCollectionFiles(signature, kind, options);

  if (read === undefined) {
    throw new VueshoError(
      `\`${kind}()\` of the folder "${own.dir ?? "content"}" gives a collection that the build didn't read. The build reads the collections that \`vuesho.config\` creates when it runs, by their folder, type and patterns: create it there, with options that are the same in the build and on the server, like a \`dir\` from the root of the project rather than one read from an environment variable or \`import.meta.dirname\`.`,
    );
  }

  // In the build's run of the config, the source of pages reads no files, while the config can still pass them on.
  if (typeof read === "string") {
    return {
      toSource: ({ baseDir } = {}) => ({
        baseDir,
        files: (() => {
          throw new VueshoError(read);
        }) as never,
      }),
    };
  }

  return createCollection(read);
}

/** Collects the pages and meta files of a folder. */
export function defineDocs<
  Page extends PageSchema = StandardSchemaV1<unknown, DefaultPageData>,
  Meta extends StandardSchemaV1<unknown, MetaData> = StandardSchemaV1<unknown, MetaData>,
  const LastModified extends boolean = false,
>(
  options?: DocsOptions<Page, Meta, LastModified>,
): Collection<{
  pageData: PageOutput<Page, LastModified>;
  metaData: StandardSchemaV1.InferOutput<Meta>;
}>;
export function defineDocs(options?: unknown): unknown {
  return defineCollection("defineDocs", options);
}

/** Collects the pages of a folder, or with `type: "meta"` its data files. */
export function defineCollections<
  Page extends PageSchema = StandardSchemaV1<unknown, DefaultPageData>,
  const LastModified extends boolean = false,
>(
  options: DocOptions<Page, LastModified> & {
    type: "doc";
    /** The folder, from the project root. */
    dir: string;
  },
): Collection<{ pageData: PageOutput<Page, LastModified>; metaData: MetaData }>;
// A data file can be any object, like an author, while the source gives it as a meta file.
export function defineCollections<
  Meta extends StandardSchemaV1<unknown, object> = StandardSchemaV1<unknown, MetaData>,
>(
  options: MetaOptions<Meta> & {
    type: "meta";
    /** The folder, from the project root. */
    dir: string;
    /** Patterns of the JSON, YAML or module files. @defaultValue ["**\/*.{json,yaml}", "**\/meta{,.*}.{js,ts}"] */
    files?: string[];
  },
): Collection<{ pageData: never; metaData: StandardSchemaV1.InferOutput<Meta> & MetaData }>;
export function defineCollections(options: unknown): unknown {
  return defineCollection("defineCollections", options);
}
