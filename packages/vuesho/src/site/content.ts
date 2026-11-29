import { AsyncLocalStorage } from "node:async_hooks";
import { dynamicLoader } from "fumadocs-core/source/dynamic";
import { parseCookies } from "h3";
import type { I18nConfig } from "../i18n/index";
import { serializePageTree } from "../pages/serialize";
import type { Context } from "./context";
import { validatePageFields, type FrontmatterFields } from "../content/schema";
import { VueshoError } from "./error";
import type { AnyPlugin } from "./plugin";
import type {
  DynamicLoader,
  DynamicSource,
  LoaderOptions,
  LoaderOutput,
  Page,
  Source,
  SourceFile,
  StaticSource,
} from "./types";

// The loaders the server keeps for audiences other than none, the one read longest ago out first. One holds about 0.9 MB
// for the 522 pages of the Fumadocs docs with its serialized page tree, and a new one takes 11 ms to read, so the roles
// of a site's readers fit, while an audience per reader reads its sources again on most requests within the limit.
export const AUDIENCES = 16;

// The site of a request, which reads one version of the content from its start to its end, or the site whose sources
// are being read, so a source reads it with `getSiteContext()` like its plugins. A source read during a request keeps
// the request's fields.
const scopes = new AsyncLocalStorage<{
  ctx: Context;
  content?: Content;
  loader?: LoaderOutput;
  request?: Request;
}>();

const runWithContext = <T>(ctx: Context, read: () => T) =>
  scopes.run({ ...scopes.getStore(), ctx }, read);

export const getRequestContext = (): Context | undefined => scopes.getStore()?.ctx;

// The request the server is answering, with the fields of its platform, or none in the build.
export const getCurrentRequest = () => scopes.getStore()?.request;

export type LoaderInput = Partial<LoaderOptions> & {
  plugins: Pick<AnyPlugin, "name" | "transformStorage" | "transformPageTree">[];
};

function resolveStaleTime(source: Source, audience: string | undefined): number | undefined {
  const { staleTime } = source as {
    staleTime?: number | ((env: { audience?: string }) => number | undefined);
  };
  return typeof staleTime === "function" ? staleTime({ audience }) : staleTime;
}

// The loader of one audience of each source, with its last output and the files each source gave it.
interface Reader {
  loader: DynamicLoader;
  latest?: LoaderOutput;
  read: Map<string | undefined, { baseDir: string | undefined; files: SourceFile[] }>;
}

export type Content = ReturnType<typeof createContent>;

/** Whether a source reads its files again once they are stale, and its pages render on demand. */
const isDynamic = (source: Source): source is DynamicSource =>
  typeof source.files === "function" && source.render !== "static";

/** The sources of the content of `createSite()` by their keys, where one source has the key `undefined`. */
export function listSources(input: Source | Record<string, Source>) {
  const single = Array.isArray(input.files) || typeof input.files === "function";
  return (single ? [[undefined, input]] : Object.entries(input)) as [string | undefined, Source][];
}

export function createContent(
  input: Source | Record<string, Source>,
  {
    i18n,
    languages,
    isStatic,
  }: { i18n?: I18nConfig; languages: readonly string[]; isStatic: boolean },
  ctxOf: () => Context,
) {
  const sources = listSources(input);
  // One source, which the loader takes alone.
  const single = sources[0] !== undefined && sources[0][0] === undefined;

  const dynamicKeys = new Set<string | undefined>();
  const audienceOf = new Map<string | undefined, NonNullable<Source["audience"]>>();
  // A `staleTime` of 0 reads the source on every request, so it gets no `Cache-Control`. A request with an audience
  // gets a private response, so the header follows the files of no audience.
  const cacheControls = new Map<string | undefined, string>();

  for (const [key, source] of sources) {
    if (source.audience) audienceOf.set(key, source.audience);
    if (!isDynamic(source)) continue;

    dynamicKeys.add(key);

    const staleTime = resolveStaleTime(source, undefined);
    if (!isStatic && staleTime && staleTime > 0) {
      cacheControls.set(key, `public, s-maxage=${Math.floor(staleTime / 1000)}`);
    }
  }

  const audienceKeys = [...audienceOf.keys()];
  const audienceCookies = new Set<string>();

  for (const { cookies } of audienceOf.values()) {
    for (const cookie of cookies) audienceCookies.add(cookie);
  }

  // The reader of no audience, which is never dropped.
  const NONE = JSON.stringify(audienceKeys.map(() => null));
  const readers = new Map<string, Reader>();
  let options: LoaderInput | undefined;
  /** The frontmatter fields of the plugins, which the pages of every source take. */
  let fields: FrontmatterFields = new Map();
  /** The files of each static source, with the fields of the plugins validated when the site starts. */
  const staticFiles = new Map<string | undefined, SourceFile[]>();

  /** The files with the frontmatter fields of the plugins of their pages validated. */
  async function validateFileFields(files: SourceFile[]): Promise<SourceFile[]> {
    if (fields.size === 0) return files;
    return Promise.all(
      files.map(async (file) => {
        if (file.type !== "page") return file;
        const name = file.absolutePath ?? file.path;
        const data = await validatePageFields(fields, file.data as Record<string, unknown>, name);

        return data === file.data ? file : ({ ...file, data } as SourceFile);
      }),
    );
  }

  async function refreshLoader(request?: Request): Promise<LoaderOutput> {
    // A request without the cookies of the audiences has none, whatever `get` would read, so a cache of the responses
    // to such requests never holds the content of an audience.
    const sent = request ? parseCookies({ req: request }) : {};
    const audiences = await Promise.all(
      audienceKeys.map((key) => {
        const { cookies, get } = audienceOf.get(key)!;
        if (!request || !cookies.some((name) => sent[name] !== undefined)) return undefined;

        return runWithContext(ctxOf(), () => get(request));
      }),
    );

    // The reader of these audiences.
    const id = JSON.stringify(audiences.map((audience) => audience ?? null));
    const known = readers.get(id);
    const reader = known ?? ({ read: new Map() } as Reader);

    if (known) {
      // A map keeps the order its keys were set in, so the reader read last moves to the end.
      readers.delete(id);
      readers.set(id, known);
    } else {
      // A loader takes a source object of its own, so each audience gets one, which records the files it reads.
      const own = sources.map(([key, source]) => {
        const at = audienceKeys.indexOf(key);
        const audience = at < 0 ? undefined : audiences[at];
        const baseDir = source.baseDir?.replace(/^\/+|\/+$/g, "") || undefined;

        // Always a new array: the loader compares a read with the last one, the same array if a source changed it in
        // place.
        const record = (files: SourceFile[]) => {
          reader.read.set(key, { baseDir, files });
          return [...files];
        };

        if (!isDynamic(source)) {
          const files = record(staticFiles.get(key)!);
          return [key, { ...source, files } as StaticSource] as const;
        }

        const { files } = source;
        const wrapped = {
          ...source,
          staleTime: resolveStaleTime(source, audience),
          files: async () => {
            const read = await runWithContext(ctxOf(), () => files({ audience }));
            return record(await validateFileFields(read));
          },
        } as DynamicSource;

        return [key, wrapped] as const;
      });

      const { slugs } = options ?? {};

      reader.loader = dynamicLoader(
        // The loader types an icon as text and passes any other icon on, so the sources are cast here.
        (single ? own[0]![1] : Object.fromEntries(own)) as never,
        {
          baseUrl: "/",
          ...options,
          // `getSlugs()` of Fumadocs encodes the names of files with `encodeURI()`, while the paths of the site are
          // decoded, so the slugs are too, and with them the URLs and the page trees.
          slugs: (file: Page, next: () => string[]) => {
            const decodeSlugs = () => next().map((slug) => decodeURI(slug));
            return slugs?.(file as never, decodeSlugs) ?? decodeSlugs();
          },
          // With `hideLocale: "always"`, the path of a page keeps its prefix and only its URL drops it (`toPageUrl()`).
          i18n: i18n?.hideLocale === "always" ? { ...i18n, hideLocale: "never" } : i18n,
        } as never,
      ) as DynamicLoader;

      readers.set(id, reader);

      if (readers.size > AUDIENCES + 1) {
        readers.delete([...readers.keys()].find((each) => each !== NONE)!);
      }
    }

    const output = await reader.loader.get();
    if (reader.latest === output) return output;

    // The sources share one tree of files per language, where the loader would make one page of two files at a path.
    const owners = new Map<string, string | undefined>();

    for (const [key, read] of reader.read) {
      const { baseDir, files } = read;

      for (const { path, locale } of files) {
        // The path at which the loader keeps the file. It reads the language from the file's own path, so with
        // `parser: "dir"` the language folder comes before `baseDir`.
        const segments = path.split("/");
        const first = segments[0] ?? "";
        const rest = segments.slice(1);

        let at = path;
        if (baseDir && i18n?.parser === "dir" && languages.includes(first) && rest.length > 0) {
          at = `${first}/${baseDir}/${rest.join("/")}`;
        } else if (baseDir) {
          at = `${baseDir}/${path}`;
        }

        const id = `${locale ?? ""}\0${at}`;
        if (owners.has(id)) {
          const owner = owners.get(id);
          const language = locale === undefined ? "" : ` in the language "${locale}"`;

          throw new VueshoError(
            owner === key
              ? `${key === undefined ? "The content source" : `The source "${key}"`} has two files at "${at}"${language}: give each file a path of its own, or a \`locale\` of its own.`
              : `The sources "${owner}" and "${key}" both have a file at "${at}"${language}: give the files of a source a folder of their own, like \`toSource({ baseDir: "blog" })\`.`,
          );
        }

        owners.set(id, key);
      }
    }

    // The serializer of Fumadocs renders React nodes, and the tree holds Vue nodes.
    output.serializePageTree = serializePageTree;
    reader.latest = output;

    return output;
  }

  function getLatest(): LoaderOutput {
    const out = readers.get(NONE)?.latest;
    if (!out) {
      throw new VueshoError(
        "The content is read before the loader is created: read it from the `configure` hook on.",
      );
    }

    return out;
  }

  // The response to a request with a cookie of an audience is private, whatever audience `get` gives it: a cache keyed by
  // a cookie that gave none would keep its copy for a reader who gains one with the same cookie.
  function isPrivate(): boolean {
    const request = audienceCookies.size > 0 ? getCurrentRequest() : undefined;
    if (!request) return false;

    const sent = parseCookies({ req: request });
    for (const name of audienceCookies) if (sent[name] !== undefined) return true;

    return false;
  }

  const content = {
    sources: sources as readonly (readonly [string | undefined, Source])[],
    keys: sources.map(([key]) => key),
    dynamicKeys: dynamicKeys as ReadonlySet<string | undefined>,
    audienceKeys,
    async start(input: LoaderInput, own: FrontmatterFields) {
      options = input;
      fields = own;

      // A static source whose `files` is a function reads them now, once, like the pages of a document it loads.
      for (const [key, source] of sources) {
        if (isDynamic(source)) continue;
        const { files } = source;
        const read = typeof files === "function" ? await runWithContext(ctxOf(), files) : files;
        staticFiles.set(key, await validateFileFields(read));
      }

      await refreshLoader();
    },
    /** The content of the request that is running, or else of no audience. */
    getLoader(): LoaderOutput {
      const scope = scopes.getStore();
      return scope?.content === content ? scope.loader! : getLatest();
    },
    // A request made inside another one of the site, like each request of the build, reads the outer one's content. The
    // build reads the content the site started with, and the server reads it again once it is stale.
    async run<T>(
      { refresh, request }: { refresh: boolean; request?: Request },
      handle: () => Promise<T>,
    ): Promise<T> {
      if (scopes.getStore()?.content === content) return handle();

      const loader = refresh ? await refreshLoader(request) : getLatest();

      return scopes.run({ ctx: ctxOf(), content, loader, request }, handle);
    },
    async revalidate(source: string | undefined) {
      if (!options) return;

      // The content of no audience is read now, and the others when a request reads them next.
      for (const [id, reader] of readers) {
        if (id !== NONE) reader.loader.invalidate(source);
      }

      await readers.get(NONE)?.loader.revalidate(source);
      await refreshLoader();
    },
    invalidate(source: string | undefined) {
      for (const reader of readers.values()) reader.loader.invalidate(source);
    },
    isPrivate,
    getCacheControl: (page: Page) => (isPrivate() ? "private" : cacheControls.get(page.type)),
  };

  return content;
}
