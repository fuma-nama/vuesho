import { watch } from "node:fs";
import { glob, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import picomatch from "picomatch";
import type { AppShape, Context, Plugin, Source, SourceFile } from "vuesho/config";
import { VueshoError } from "vuesho/config";

/** The functions of the `routes` hook of a plugin. */
type RouteFns = Parameters<NonNullable<Plugin["routes"]>>[0];

/** A file of the folder, as `parse` receives it. */
export interface LocalFile {
  /** The path from the folder, with `/`. */
  path: string;
  absolutePath: string;
  /** Reads the file as text. A file that is never read, like an image, costs nothing. */
  read: () => Promise<string>;
}

/** A file of the folder, with what `parse` returned for it. */
export interface LocalEntry<T> {
  path: string;
  absolutePath: string;
  parsed: T;
}

export interface LocalContentOptions<T> {
  /**
   * The folder, relative to the root of the project. The build copies the files of it that the server reads into a
   * built server's output, while a folder outside the project, given by its absolute path, is read where it is.
   */
  dir: string;
  /** Glob patterns for the content files, relative to `dir`. Files and folders starting with `.` are left out. */
  include: readonly string[];
  /**
   * Builds the content source's files from the parsed files that match `include`. It runs again only when one of them
   * changes, so the loader keeps its pages otherwise.
   *
   * @defaultValue the page or meta file each one parsed to, and nothing for `undefined`
   */
  build?: (entries: LocalEntry<T>[]) => SourceFile[];
  /**
   * Serves the folder's files that `serve` allows, like the pages' images, never hidden ones, at the route `path`,
   * through `localContentPlugin()`. A server reads them from the folder, and a build writes them. Without it, the folder
   * serves no file.
   */
  files?: {
    /** The route of the files, which no other folder of the site has. */
    path: string;
    /**
     * Whether the route serves a file, given its path in the folder and, for a file that `include` lists, its parsed
     * entry. Never serve a content file, listed or not, like a Markdown file outside `include`, since its source would
     * be public, drafts included.
     */
    serve: (file: string, entry: LocalEntry<T> | undefined) => boolean;
    /**
     * Gives a file's URL from its path in the folder, for files served elsewhere, like a copy of the folder in
     * `public/` or a CDN. Return `undefined` to serve the file from the route. A site path gets the base path.
     */
    url?: (file: string) => string | undefined;
  };
}

export interface LocalSourceOptions {
  /** The folder for the pages in the site's file tree, which sets their URLs. */
  baseDir?: string;
  /**
   * How long the server keeps what it read, in milliseconds. The first request after that reads the folder again and
   * parses the changed files. In development, any change in the folder reads it again.
   *
   * @defaultValue until `revalidateLoader()`
   */
  staleTime?: number;
}

/** A folder of content, made by {@link createLocalContent}. */
export interface LocalContent {
  /** The absolute path of the folder. */
  readonly dir: string;
  /**
   * Creates a dynamic content source of the files of the folder, which `localContentPlugin()` serves. A package built on
   * this one, like `@vuesho/obsidian`, gives the site a source of its own kind with the files of this one, which holds
   * the folder under a symbol of the package, and its plugin serves the folder with `serveFolders()` of that symbol.
   */
  source: (options?: LocalSourceOptions) => Source;
  /**
   * Gives the URL of a relative image or file in a page of the folder. It tries `files.url`, then the route of the
   * files, a path of the site without the base path. A file the route doesn't serve gives `undefined`, so its link
   * stays as written.
   */
  src: (url: string, file: string) => string | undefined;
}

/** What the route of the files of a folder, and a built server, read of it. */
interface Folder {
  /** The route of the files, without its trailing slash, or none without `files`. */
  route: string | undefined;
  /** Whether the route serves a file, by its path in the folder. */
  isServed: (file: string) => boolean;
  /** The files of the last read that the route serves. */
  servedFiles: () => string[];
  /** The files of the last read that a server reads: those that `include` lists, and those that the route serves. */
  serverFiles: () => string[];
}

/** What the route of the files and a built server read of each folder, which `LocalContent` keeps to itself. */
const folders = new WeakMap<LocalContent, Folder>();

/** The key of the folder on a source of `createLocalContent()`, which marks the sources that `localContentPlugin()` serves. */
const folderKey: unique symbol = Symbol("vuesho:local-content");

/** The parse of a file, kept while the modification time and the size of the file stay the same. */
interface ParseRecord<T> {
  mtime: number;
  size: number;
  entry: Promise<LocalEntry<T>>;
  done?: LocalEntry<T>;
}

/** A file that `include` lists, with its entry, or the error of its parse. */
type ParseResult<T> = { path: string; entry: LocalEntry<T> } | { path: string; error: Error };

/**
 * The media types of the files a folder serves, by extension. Any other extension is served as
 * `application/octet-stream`, which a browser saves rather than opens.
 */
const MEDIA_TYPES: Readonly<Record<string, string>> = {
  ".apng": "image/apng",
  ".avif": "image/avif",
  ".bmp": "image/bmp",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
  ".flac": "audio/flac",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".mov": "video/quicktime",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".json": "application/json",
  ".csv": "text/csv; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
};

/**
 * A folder can hold files that the site receives, like an Obsidian vault, and an SVG opened at its URL would run its
 * scripts at the origin of the site. SVG is the only type above that runs any, so it gets the default
 * `contentSecurityPolicy` of the image optimizer of Next.js (`next/dist/shared/lib/image-config.js` of Next.js 16.4),
 * which the self-hosted image optimizer of Vuesho sends too.
 */
const SVG_POLICY = "script-src 'none'; frame-src 'none'; sandbox;";

/**
 * Whether an error of the file system says that a path doesn't exist: no such file, or a part of the path that is a
 * file, which `existsSync()` reads as missing too.
 */
export const isMissingPath = (error: unknown): boolean => {
  const { code } = error as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR";
};

/** A file that failed to parse, at its line and column when its error has them, with the code of the error. */
function describeFailure(error: Error): string {
  if (!(error instanceof VueshoError)) return error.message;

  const { file, line, column, code, reason } = error;
  const at = [file, line, line === undefined ? undefined : column].filter(
    (part) => part !== undefined,
  );
  return `${at.join(":")}: ${reason}${code === undefined ? "" : ` (${code})`}`;
}

/** The path of a file from a folder, with `/`, or none for a file outside it. */
function getPathInFolder(dir: string, file: string): string | undefined {
  const relative = path.relative(dir, file);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
    return;

  return relative.split(path.sep).join("/");
}

/**
 * Reads the files of a folder as a content source at runtime. Each read lists the folder, parses the files that changed
 * since the last read, by their modification time and size, and builds the files of the source from all of them.
 * `localContentPlugin()` serves the files that `files` allows, and in development reloads the page when the folder
 * changes.
 *
 * @param parse Parses a file, and runs again once the file changes. A problem throws, and the problems of every file are
 * reported in one error.
 */
export function createLocalContent<T>(
  // `parse` is an argument of its own, since TypeScript infers `T` from the functions of one object in the order they
  // are written, so a `serve` or a `build` written before `parse` would see `unknown` for what `parse` returns.
  parse: (file: LocalFile) => Promise<T>,
  { dir, include, build, files }: LocalContentOptions<T>,
): LocalContent {
  const root = path.resolve(dir);
  const route = files?.path.replace(/\/+$/, "");
  const listed = picomatch(include as string[]);
  const parses = new Map<string, ParseRecord<T>>();
  /**
   * The files of the last read. The route serves only these, since the listing follows no symbolic link while a read
   * of a path would, like `linked/secret.txt` of a link out of the folder.
   */
  let lastFiles = new Set<string>();
  /** The file that each entry parsed to, without `build`. */
  const parsedFiles = new WeakMap<LocalEntry<T>, SourceFile>();

  /** Parses a file that `include` lists, unless it is unchanged since its last parse. */
  async function parseFile(file: string): Promise<ParseResult<T> | undefined> {
    const info = await stat(path.join(root, file)).catch((error: unknown) => {
      if (!isMissingPath(error)) throw error;
    });
    // A file removed since the listing is left out.
    if (!info) return;

    try {
      let record = parses.get(file);
      if (!(record && record.mtime === info.mtimeMs && record.size === info.size)) {
        const absolutePath = path.join(root, file);
        const parsing = parse({
          path: file,
          absolutePath,
          read: () => readFile(absolutePath, "utf8"),
        });
        const next: ParseRecord<T> = {
          mtime: info.mtimeMs,
          size: info.size,
          entry: parsing.then(
            (parsed) => (next.done = { path: file, absolutePath, parsed }),
            (error: unknown) => {
              // The next read parses a file that failed again.
              if (parses.get(file) === next) parses.delete(file);
              if (!(error instanceof VueshoError)) {
                throw new VueshoError((error as Error).message, {
                  file: absolutePath,
                  cause: error,
                });
              }
              const { reason, file: at = absolutePath, line, column, code } = error;
              throw new VueshoError(reason, { file: at, line, column, code, cause: error });
            },
          ),
        };
        parses.set(file, next);
        record = next;
      }

      return { path: file, entry: await record.entry };
    } catch (error) {
      return { path: file, error: error as Error };
    }
  }

  const isServed = (file: string) => {
    // The listing has no hidden file.
    if (!files || !lastFiles.has(file)) return false;
    if (!listed(file)) return files.serve(file, undefined);

    const entry = parses.get(file)?.done;
    return entry !== undefined && files.serve(file, entry);
  };

  const content: LocalContent = {
    dir: root,
    source({ baseDir, staleTime } = {}) {
      /** The last read, whose files a read with the same entries returns again, so the loader keeps its pages. */
      let last: { entries: LocalEntry<T>[]; files: SourceFile[] } | undefined;

      return {
        baseDir,
        staleTime,
        [folderKey]: content,
        async files() {
          // Lists the folder, and parses the files that `include` lists. `glob` lists nothing for a folder that doesn't
          // exist, so a wrong path, or a runtime without a disk, would give an empty source without a word.
          const info = await stat(root).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          });
          if (!info?.isDirectory()) {
            throw new VueshoError(
              `The folder ${root} of a local content source ${info ? "is a file" : "doesn't exist"}. Fix the path, or deploy the folder with the server. On a runtime without a disk, like Cloudflare Workers, build a static output, which reads the folder at build time.`,
            );
          }

          // The files of the folder, sorted. `glob` of `node:fs` skips names starting with `.` and follows no symbolic
          // link, and `exclude` leaves out the links themselves.
          const listing: string[] = [];
          const dirents = glob("**/*", {
            cwd: root,
            withFileTypes: true,
            exclude: (entry) => entry.isSymbolicLink(),
          });
          for await (const entry of dirents) {
            if (entry.isFile())
              listing.push(getPathInFolder(root, path.join(entry.parentPath, entry.name))!);
          }
          listing.sort();
          lastFiles = new Set(listing);

          const results = await Promise.all(listing.filter((file) => listed(file)).map(parseFile));
          const current = new Set<string>();
          const entries: LocalEntry<T>[] = [];
          const failed: Error[] = [];
          // The last good entries by their paths, which a file that fails keeps.
          let lastEntries: Map<string, LocalEntry<T>> | undefined;

          for (const file of results) {
            if (file === undefined) continue;
            current.add(file.path);

            if ("entry" in file) {
              entries.push(file.entry);
              continue;
            }

            failed.push(file.error);
            lastEntries ??= new Map(last?.entries.map((entry) => [entry.path, entry]));
            const good = lastEntries.get(file.path);
            if (good) entries.push(good);
          }

          // The parses of the files that are gone are dropped.
          for (const file of parses.keys()) {
            if (!current.has(file)) parses.delete(file);
          }

          if (failed.length > 0) {
            const messages = failed.map(describeFailure).join("\n");
            const error = new VueshoError(
              `Files of the content source ${root} are not valid:\n${messages}`,
              {
                cause: failed,
              },
            );
            // The first read fails, in development and in a build too. On a server, a later read logs the error and
            // keeps the last good parse of each file that fails, or leaves out a new one, so one bad edit doesn't fail
            // every page of the source. Only development has `import.meta.hot`.
            if (!last || import.meta.hot !== undefined) throw error;
            console.error(error);
          }

          const same =
            last?.entries.length === entries.length &&
            entries.every((entry, i) => entry === last!.entries[i]);
          if (!same) {
            // Without `build`, each entry gives the page or meta file it parsed to, and the same object for the same
            // entry, so the loader keeps it.
            const built = build
              ? build(entries)
              : entries.flatMap((entry) => {
                  if (!entry.parsed) return [];

                  let file = parsedFiles.get(entry);
                  if (!file) {
                    file = {
                      path: entry.path,
                      absolutePath: entry.absolutePath,
                      ...(entry.parsed as object),
                    } as SourceFile;
                    parsedFiles.set(entry, file);
                  }

                  return [file];
                });

            last = { entries, files: built };
          }

          return last!.files;
        },
      } as Source;
    },
    src(relative, from) {
      let file: string | undefined;
      try {
        file = relative
          .replace(/[?#].*$/, "")
          .split("/")
          .map(decodeURIComponent)
          .join("/");
      } catch {
        return;
      }

      file = getPathInFolder(root, path.resolve(path.dirname(from), file));
      if (file === undefined || !isServed(file)) return;
      return files!.url?.(file) ?? `${route}/${file.split("/").map(encodeURIComponent).join("/")}`;
    },
  };

  folders.set(content, {
    route,
    isServed,
    servedFiles: () => [...lastFiles].filter(isServed),
    serverFiles: () => [...lastFiles].filter((file) => listed(file) || isServed(file)),
  });
  return content;
}

/** A folder, made by {@link createLocalContent}, with the key in `createSite()` of a source that reads it. */
type FolderSource = readonly [key: AppShape["source"], folder: LocalContent];

/** The keys of the sources of each folder, since a folder can give several sources. */
function groupByFolder(sources: Iterable<FolderSource>): Map<LocalContent, AppShape["source"][]> {
  const out = new Map<LocalContent, AppShape["source"][]>();
  for (const [key, folder] of sources) {
    const keys = out.get(folder);
    if (keys) keys.push(key);
    else out.set(folder, [key]);
  }

  return out;
}

/**
 * In development, reads the sources of each folder again when a file of the folder changes, also a folder without a
 * page yet.
 */
function watchFolders(ctx: Context, sources: Iterable<FolderSource>): void {
  // Only development has `import.meta.hot`, since the server runs in Vite's module runner there, which compiles every
  // package built on Vuesho.
  if (import.meta.hot === undefined) return;

  for (const [{ dir }, keys] of groupByFolder(sources)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watcher = watch(dir, { recursive: true, signal: ctx.signal }, () => {
      // A save fires several events, so the sources are read again once, after the last one.
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const key of keys) ctx.invalidateLoader(key);
      }, 50);
    });

    watcher.on("error", (error) => {
      console.warn(`The folder ${dir} is no longer watched: ${error.message}`);
      watcher.close();
    });
    ctx.signal.addEventListener("abort", () => clearTimeout(timer));
  }
}

/**
 * Creates the route of the files of each folder with `files`, which serves the files `files.serve` allows, and a build
 * writes for a static source. Two folders at one route fail the start of the site, since both can have a file at the
 * same path.
 */
function createFileRoutes(
  ctx: Context,
  { createApi }: Pick<RouteFns, "createApi">,
  sources: Iterable<FolderSource>,
): void {
  const routes = new Map<string, LocalContent>();
  for (const [content, keys] of groupByFolder(sources)) {
    const root = content.dir;
    const { route, isServed, servedFiles } = folders.get(content)!;
    if (route === undefined) continue;

    const other = routes.get(route);
    if (other) {
      throw new VueshoError(
        `The folders ${other.dir} and ${root} both serve their files at "${route}": give one of them another \`files.path\`.`,
      );
    }
    routes.set(route, content);

    // The route renders like the pages of the folder, so a build writes the files of a static source.
    const render = ctx.getContentRender(keys);
    createApi({
      path: `${route}/[...path]`,
      render,
      staticParams:
        render === "static"
          ? async () => servedFiles().map((file) => ({ path: file.split("/") }))
          : undefined,
      GET: async (_request, { params }) => {
        const file = getPathInFolder(root, path.resolve(root, ...params.path));
        const data =
          file !== undefined && isServed(file)
            ? await readFile(path.join(root, file)).catch((error: unknown) => {
                if (!isMissingPath(error)) throw error;
              })
            : undefined;
        if (file === undefined || !data) return new Response("Not Found", { status: 404 });

        const type = MEDIA_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
        const headers: Record<string, string> = { "Content-Type": type };
        if (type === "image/svg+xml") headers["Content-Security-Policy"] = SVG_POLICY;

        return new Response(new Uint8Array(data), { headers });
      },
    });
  }
}

/**
 * Each folder inside the project, with the files that a built server reads of it, which the build copies into the
 * server's output, so a relative `dir` finds them there, also a folder without such a file. A folder outside the
 * project, given by its absolute path, is read where it is.
 */
async function listServerFiles(sources: Iterable<FolderSource>): Promise<string[]> {
  // The build copies each file at its real path from the real root, where the site runs (`listServerFiles()` of
  // `vuesho`), so a folder that is a link out of the project would land outside the folder its `dir` names.
  const root = await realpath(process.cwd());
  const contents = new Set(Array.from(sources, ([, content]) => content));
  const lists = await Promise.all(
    [...contents].map(async (content) => {
      const dir = await realpath(content.dir);
      if (getPathInFolder(root, dir) === undefined) return [];

      const files = folders.get(content)!.serverFiles();
      return [dir, ...files.map((file) => path.join(dir, file))];
    }),
  );

  return lists.flat();
}

/** The folders that the sources of the site hold under `key`, with the keys of the sources in `createSite()`. */
function collectFolders(ctx: Context, key: symbol): FolderSource[] {
  return [...ctx.getSources()].flatMap(([sourceKey, source]) => {
    // The type of a source declares no symbol of a plugin.
    const folder = (source as unknown as Partial<Record<symbol, LocalContent>>)[key];
    return folder ? [[sourceKey, folder] as const] : [];
  });
}

/**
 * The hooks of a plugin that serves the folders of `createLocalContent()` that the sources of the site hold under `key`,
 * a symbol of the plugin, like the vaults of `@vuesho/obsidian`. The plugin spreads them into its own. For each folder:
 *
 * - The route of `files` serves the files that `files.serve` allows, and a static build writes them. Two folders at one
 *   route fail the start of the site, since both can have a file at the same path.
 * - A built server gets the files it reads of a folder inside the project in its output, while a folder outside the
 *   project, given by its absolute path, is read where it is.
 * - In development, a change of a file reads the sources of the folder again, also of a folder without a page yet.
 */
export function serveFolders(key: symbol): Pick<Plugin, "configure" | "routes" | "serverFiles"> {
  return {
    configure() {
      watchFolders(this, collectFolders(this, key));
    },
    routes(fns) {
      createFileRoutes(this, fns, collectFolders(this, key));
    },
    serverFiles() {
      return listServerFiles(collectFolders(this, key));
    },
  };
}

/**
 * Serves the folder of every source of `createLocalContent()` that the site lists, as `serveFolders()` does: the files
 * that `files.serve` allows at the route of `files`, the files that a built server reads in its output, and in
 * development a reload of the page when the folder changes. A source of another kind built on a folder, like a vault of
 * `@vuesho/obsidian`, holds its folder under a symbol of its own, and the plugin of its kind serves it.
 */
export function localContentPlugin(): Plugin {
  return { name: "local-content", ...serveFolders(folderKey) };
}
