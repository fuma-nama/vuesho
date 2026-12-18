import { watch } from "node:fs";
import { glob, readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import picomatch from "picomatch";
import type { AppShape, Context, Plugin, Source, SourceFile } from "vuesho/config";
import { VueshoError } from "vuesho/config";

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
   * Serves the folder's files that `serve` allows, like the pages' images, at the route `path`. Without it, the folder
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
  /** Creates a dynamic content source of the files of the folder, which `localContentPlugin()` serves. */
  source: (options?: LocalSourceOptions) => Source;
  /**
   * Gives the site path of a relative image or file in a page of the folder, from `files.url` or the route of the files,
   * or `undefined` for a file the route doesn't serve. A site path is decoded but for `%`, `?` and `#`, and
   * `addBasePath()` encodes it.
   */
  src: (url: string, file: string) => string | undefined;
}

interface Folder {
  route: string | undefined;
  isServed: (file: string) => boolean;
  routeFiles: () => string[];
  serverFiles: () => string[];
}

const folders = new WeakMap<LocalContent, Folder>();

const folderKey: unique symbol = Symbol("vuesho:local-content");

interface ParseRecord<T> {
  mtime: number;
  size: number;
  entry: Promise<LocalEntry<T>>;
  done?: LocalEntry<T>;
}

type ParseResult<T> = { path: string; entry: LocalEntry<T> } | { path: string; error: Error };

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

// An SVG opened at its URL runs its scripts at the origin of the site, and a folder can hold files the site received,
// like an Obsidian vault. The policy is the default `contentSecurityPolicy` of the image optimizer of Next.js
// (`next/dist/shared/lib/image-config.js` of Next.js 16.4).
const SVG_POLICY = "script-src 'none'; frame-src 'none'; sandbox;";

export const isMissingPath = (error: unknown): boolean => {
  const { code } = error as NodeJS.ErrnoException;
  return code === "ENOENT" || code === "ENOTDIR";
};

function describeFailure(error: Error): string {
  if (!(error instanceof VueshoError)) return error.message;

  const { file, line, column, code, reason } = error;
  const at = [file, line, line === undefined ? undefined : column].filter(
    (part) => part !== undefined,
  );
  return `${at.join(":")}: ${reason}${code === undefined ? "" : ` (${code})`}`;
}

function getPathInFolder(dir: string, file: string): string | undefined {
  const relative = path.relative(dir, file);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    return;
  }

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
  // The route serves only listed files, since the listing follows no symbolic link while a read of a path would, like
  // `linked/secret.txt` of a link out of the folder.
  let lastFiles = new Set<string>();
  const parsedFiles = new WeakMap<LocalEntry<T>, SourceFile>();

  async function parseFile(file: string): Promise<ParseResult<T> | undefined> {
    const info = await stat(path.join(root, file)).catch((error: unknown) => {
      if (!isMissingPath(error)) throw error;
    });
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
    if (!files || !lastFiles.has(file)) return false;
    if (!listed(file)) return files.serve(file, undefined);

    const entry = parses.get(file)?.done;
    return entry !== undefined && files.serve(file, entry);
  };

  const content: LocalContent = {
    dir: root,
    source({ baseDir, staleTime } = {}) {
      let last: { entries: LocalEntry<T>[]; files: SourceFile[] } | undefined;

      return {
        baseDir,
        staleTime,
        [folderKey]: content,
        async files() {
          const info = await stat(root).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          });
          if (!info?.isDirectory()) {
            throw new VueshoError(
              `The folder ${root} of a local content source ${info ? "is a file" : "doesn't exist"}. Fix the path, or deploy the folder with the server. On a runtime without a disk, like Cloudflare Workers, build a static output, which reads the folder at build time.`,
            );
          }

          // `glob` of `node:fs` skips names starting with `.` and follows no symbolic link, and `exclude` leaves out the
          // links themselves.
          const listing: string[] = [];
          const dirents = glob("**/*", {
            cwd: root,
            withFileTypes: true,
            exclude: (entry) => entry.isSymbolicLink(),
          });
          for await (const entry of dirents) {
            if (entry.isFile()) {
              listing.push(getPathInFolder(root, path.join(entry.parentPath, entry.name))!);
            }
          }
          listing.sort();
          lastFiles = new Set(listing);

          const results = await Promise.all(listing.filter((file) => listed(file)).map(parseFile));
          const current = new Set<string>();
          const entries: LocalEntry<T>[] = [];
          const failed: Error[] = [];
          let lastEntriesByPath: Map<string, LocalEntry<T>> | undefined;

          for (const file of results) {
            if (file === undefined) continue;
            current.add(file.path);

            if ("entry" in file) {
              entries.push(file.entry);
              continue;
            }

            failed.push(file.error);
            lastEntriesByPath ??= new Map(last?.entries.map((entry) => [entry.path, entry]));
            const good = lastEntriesByPath.get(file.path);
            if (good) entries.push(good);
          }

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
            const isFirstRead = last === undefined;
            const isDevelopment = import.meta.hot !== undefined;
            if (isFirstRead || isDevelopment) throw error;
            console.error(error);
          }

          const same =
            last?.entries.length === entries.length &&
            entries.every((entry, i) => entry === last!.entries[i]);
          if (!same) {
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
      return files!.url?.(file) ?? `${route}/${file.replace(/[%?#]/g, encodeURIComponent)}`;
    },
  };

  folders.set(content, {
    route,
    isServed,
    routeFiles: () => [...lastFiles].filter(isServed),
    serverFiles: () => [...lastFiles].filter((file) => listed(file) || isServed(file)),
  });
  return content;
}

type FolderSource = readonly [key: AppShape["source"], folder: LocalContent];

function groupByFolder(sources: Iterable<FolderSource>): Map<LocalContent, AppShape["source"][]> {
  const out = new Map<LocalContent, AppShape["source"][]>();
  for (const [key, folder] of sources) {
    const keys = out.get(folder);
    if (keys) keys.push(key);
    else out.set(folder, [key]);
  }

  return out;
}

function watchFolders(ctx: Context, sources: Iterable<FolderSource>): void {
  // Only development has `import.meta.hot`, since the server runs in Vite's module runner there, which compiles every
  // package built on Vuesho.
  if (import.meta.hot === undefined) return;

  for (const [{ dir }, keys] of groupByFolder(sources)) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watcher = watch(dir, { recursive: true, signal: ctx.signal }, () => {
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

function createFileRoutes(
  ctx: Context,
  { createApi }: Pick<RouteFns, "createApi">,
  sources: Iterable<FolderSource>,
): void {
  const routes = new Map<string, LocalContent>();
  for (const [content, keys] of groupByFolder(sources)) {
    const root = content.dir;
    const { route, isServed, routeFiles } = folders.get(content)!;
    if (route === undefined) continue;

    const other = routes.get(route);
    if (other) {
      throw new VueshoError(
        `The folders ${other.dir} and ${root} both serve their files at "${route}": give one of them another \`files.path\`.`,
      );
    }
    routes.set(route, content);

    const render = ctx.getContentRender(keys);
    createApi({
      path: `${route}/[...path]`,
      render,
      staticParams:
        render === "static"
          ? async () => routeFiles().map((file) => ({ path: file.split("/") }))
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

async function listServerFiles(sources: Iterable<FolderSource>): Promise<string[]> {
  // The build copies each file at its real path from the real root, where the site runs (`listServerFiles()` of
  // `vuesho`), so a folder that is a link out of the project would land outside the folder its `dir` names.
  const root = await realpath(process.cwd());
  const contents = new Set(Array.from(sources, ([, content]) => content));
  const lists = await Promise.all(
    [...contents].map(async (content) => {
      const dir = await realpath(content.dir);
      const isInsideProject = getPathInFolder(root, dir) !== undefined;
      if (!isInsideProject) return [];

      const files = folders.get(content)!.serverFiles();
      return [dir, ...files.map((file) => path.join(dir, file))];
    }),
  );

  return lists.flat();
}

function collectFolders(ctx: Context, key: symbol): FolderSource[] {
  return [...ctx.getSources()].flatMap(([sourceKey, source]) => {
    // The type of a source declares no symbol of a plugin.
    const folder = (source as unknown as Partial<Record<symbol, LocalContent>>)[key];
    return folder ? [[sourceKey, folder] as const] : [];
  });
}

/**
 * The hooks that serve the folders of `createLocalContent()` that the sources of the site hold under `key`, a symbol of
 * the plugin, like the vaults of `@vuesho/obsidian`. A plugin spreads them into its own.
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
 * Serves the folder of every source of `createLocalContent()` that the site lists, with `serveFolders()`: its files at
 * the route of `files`, its files in a built server's output, and in development a reload when it changes.
 */
export function localContentPlugin(): Plugin {
  return { name: "local-content", ...serveFolders(folderKey) };
}
