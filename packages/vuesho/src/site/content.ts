import { AsyncLocalStorage } from "node:async_hooks";
import { createGetUrl } from "fumadocs-core/source";
import { dynamicLoader } from "fumadocs-core/source/dynamic";
import { parseCookies } from "h3";
import type { I18nConfig } from "../i18n/index";
import { serializePageTree } from "../pages/serialize";
import { escapeSitePath } from "../routes/paths";
import type { Context } from "./context";
import { validatePageFields, type FrontmatterFields } from "../content/schema";
import { VueshoError } from "./error";
import { resolveFolderData } from "./folder-data";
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

const scopes = new AsyncLocalStorage<{
  ctx: Context;
  content?: Content;
  loader?: LoaderOutput;
  request?: Request;
}>();

const runWithContext = <T>(ctx: Context, read: () => T) =>
  scopes.run({ ...scopes.getStore(), ctx }, read);

export const getRequestContext = (): Context | undefined => scopes.getStore()?.ctx;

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

interface Reader {
  loader: DynamicLoader;
  latest?: LoaderOutput;
  read: Map<string | undefined, { baseDir: string | undefined; files: SourceFile[] }>;
}

export type Content = ReturnType<typeof createContent>;

const isDynamic = (source: Source): source is DynamicSource =>
  typeof source.files === "function" && source.render !== "static";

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

  const NONE = JSON.stringify(audienceKeys.map(() => null));
  const readers = new Map<string, Reader>();
  let options: LoaderInput | undefined;
  let fields: FrontmatterFields = new Map();
  const staticFiles = new Map<string | undefined, SourceFile[]>();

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

    const id = JSON.stringify(audiences.map((audience) => audience ?? null));
    const known = readers.get(id);
    const reader = known ?? ({ read: new Map() } as Reader);

    if (known) {
      readers.delete(id);
      readers.set(id, known);
    } else {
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
            return record(await validateFileFields(await resolveFolderData(read)));
          },
        } as DynamicSource;

        return [key, wrapped] as const;
      });

      const { slugs, url } = options ?? {};
      // With `hideLocale: "always"`, the path of a page keeps its prefix and only its URL drops it (`toPageUrl()`).
      const loaderI18n =
        i18n?.hideLocale === "always" ? { ...i18n, hideLocale: "never" as const } : i18n;
      const getUrl = url ?? createGetUrl("/", loaderI18n);

      // Its `serializePageTree()` gives the tree as text, unlike Vuesho's, which replaces it below.
      reader.loader = dynamicLoader(
        // The loader types an icon as text and passes any other icon on, so the sources are cast here.
        (single ? own[0]![1] : Object.fromEntries(own)) as never,
        {
          ...options,
          // `getSlugs()` of Fumadocs encodes each name of a file, while the slugs of a page are its names, decoded like
          // the params of a route, and its URL is a path of the site.
          slugs: (file: Page, next: () => string[]) => {
            const decodeSlugs = () => next().map((slug) => decodeURIComponent(slug));
            return slugs?.(file as never, decodeSlugs) ?? decodeSlugs();
          },
          url: (names: string[], locale?: string) => getUrl(names.map(escapeSitePath), locale),
          i18n: loaderI18n,
        } as never,
      ) as unknown as DynamicLoader;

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

      for (const [key, source] of sources) {
        if (isDynamic(source)) continue;
        const { files } = source;
        const read = typeof files === "function" ? await runWithContext(ctxOf(), files) : files;
        staticFiles.set(key, await validateFileFields(await resolveFolderData(read)));
      }

      await refreshLoader();
    },
    getLoader(): LoaderOutput {
      const scope = scopes.getStore();
      return scope?.content === content ? scope.loader! : getLatest();
    },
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
