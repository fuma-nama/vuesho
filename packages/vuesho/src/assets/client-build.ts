import { toReservedPath } from "../routes/paths";

/**
 * The folder of the chunks of pages in the browser build, with the chunks that only pages load. It is two folders deep,
 * like `PRIVATE_MODULES`, so a chunk that the server serves from there imports the chunks of the app, like
 * `../../assets/vue.js`, at the URLs the app loads them from, and the browser runs one copy of each.
 */
export const PAGE_CHUNKS = toReservedPath("/m/").slice(1);

/**
 * The start of the path of the chunks that the build kept out of its public output, served at
 * `/_vuesho/p-<page>/<file>`, where the key of the page completes the folder, so a chunk that one of them imports from
 * its own folder is requested for the page too.
 */
export const PRIVATE_MODULES = toReservedPath("/p-");

const PAGE_CHUNK = new RegExp(`/${PAGE_CHUNKS}([^/]+)$`);

/** The file of a chunk of `PAGE_CHUNKS` by its URL, or none for another chunk. */
export const parsePageChunkFile = (url: string) => PAGE_CHUNK.exec(url)?.[1];

/**
 * The URL of a chunk that the server serves for a page, with the base path. It names the page, in one segment of
 * base64url, so middleware receives the page of the request, and the route serves the chunk only for a page that the
 * request's content has.
 */
export function formatPrivateModuleUrl(base: string, page: string, file: string): string {
  // base64url of the UTF-8 bytes of the path.
  const base64 = btoa(String.fromCharCode(...new TextEncoder().encode(page)));
  const key = base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

  return `${base}${PRIVATE_MODULES.slice(1)}${key}/${file}`;
}

/** The page that a key of `formatPrivateModuleUrl()` names, or none. */
export function parsePrivateModuleKey(key: string): string | undefined {
  if (!/^[\w-]+$/.test(key)) return;

  try {
    const binary = atob(key.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const page = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return page.startsWith("/") ? page : undefined;
  } catch {
    return;
  }
}

/**
 * A stylesheet of a page: a file of the browser build, or in development its text with the id of its module, which
 * Vite's client takes over from the `<style data-vite-dev-id>` of the page.
 */
export type Stylesheet = { href: string } | { id: string; content: string };

/** The files that the browser loads for a module. */
export interface ModuleFiles {
  url: string;
  css: Stylesheet[];
  /** The chunks it loads from the public output, without those the build kept out of it. */
  js: string[];
  /**
   * For a chunk that the build kept out of its public output: the files of `privateModules` that a page with it loads
   * from the folder of its URL, which names the page, its own first.
   */
  private?: string[];
  /** With `private`, the other chunks of the folder that it reaches, which the server serves there too. */
  lazy?: string[];
}

/** The browser build, which names a module by its id from the root, as `@vitejs/plugin-vue` does. */
export interface ClientBuild {
  entry: string;
  /** The module of the app, whose static imports, like the stylesheet of the site, every page loads. */
  app: string;
  getModuleFiles(module: string): Promise<ModuleFiles | undefined>;
  /** In a build, the chunks of `PAGE_CHUNKS` that no file of the public output loads when it uses `modules`. */
  findUnusedPageChunks?(modules: Iterable<string>): string[];
  /**
   * The code that the server serves for a file of `PAGE_CHUNKS` at the URL of a page that loads it: a chunk that the
   * build kept out of its public output, or a module that re-exports a public chunk of the folder.
   */
  privateModules?: Readonly<Record<string, () => Promise<string>>>;
}

/** The manifest of the browser build: its chunks, as the server of a build reads them. */
export interface ClientManifest {
  /** Each chunk: its URL, its stylesheets, the chunks it imports and loads with `import()`, and its default export. */
  chunks: [
    url: string,
    css: string[],
    imports: number[],
    dynamicImports: number[],
    exportsDefault: boolean,
  ][];
  /** The chunk of each module, by its id from the root. */
  modules: Record<string, number>;
  /** The one stylesheet of a build that doesn't split its CSS, which every page loads. */
  css: string[];
}

/**
 * The stylesheets and chunks of the module of a body, which its page imports from `module`. That URL isn't the chunk's
 * own for a chunk the server serves, so its files load from the folder of that URL.
 */
function collectBodyFiles(files: ModuleFiles, module: string): { css: Stylesheet[]; js: string[] } {
  const folder = module.slice(0, module.lastIndexOf("/") + 1);
  const own = files.private?.map((file) => folder + file) ?? [module];

  return { css: files.css, js: [...own, ...files.js] };
}

/** The URLs of the stylesheets that are files, without the text of a stylesheet in development. */
const collectStylesheetFiles = (css: readonly Stylesheet[]) =>
  css.flatMap((each) => ("href" in each ? [each.href] : []));

/**
 * The stylesheets and modules that a page loads for the modules it rendered and the files of its bodies, each body by
 * the URL its page imports it from.
 */
export async function collectAssets(
  build: ClientBuild,
  modules: readonly string[],
  bodies: readonly { module: string; file: string }[] = [],
): Promise<{ entry: string; css: Stylesheet[]; js: string[] }> {
  const [ofModules, ofBodies] = await Promise.all([
    Promise.all([build.app, ...modules].map((module) => build.getModuleFiles(module))),
    Promise.all(
      bodies.map(async ({ module, file }) => {
        const files = await build.getModuleFiles(file);
        return files && collectBodyFiles(files, module);
      }),
    ),
  ]);

  const css = new Map<string, Stylesheet>();
  const js = new Set<string>();

  for (const files of [...ofModules, ...ofBodies]) {
    for (const each of files?.css ?? []) {
      const key = "href" in each ? each.href : each.id;
      if (!css.has(key)) css.set(key, each);
    }
  }

  // The modules of the bodies come first, since the app imports them before it renders.
  for (const files of [...ofBodies, ...ofModules]) {
    for (const href of files?.js ?? []) js.add(href);
  }

  return { entry: build.entry, css: [...css.values()], js: [...js] };
}

/**
 * What a navigation to a page loads for the module of a body, besides the module itself and what the app loaded: the
 * URLs of its stylesheets and of its chunks. In development, Vite's client loads the CSS of a module itself, so there
 * are none.
 */
export async function collectNavigationFiles(
  build: Pick<ClientBuild, "app" | "getModuleFiles">,
  files: ModuleFiles,
  module: string,
): Promise<{ css: string[]; js: string[] }> {
  const own = collectBodyFiles(files, module);
  const css = collectStylesheetFiles(own.css);
  const js = own.js.filter((href) => href !== module);
  if (css.length === 0 && js.length === 0) return { css, js };

  const app = await build.getModuleFiles(build.app);
  const loaded = new Set(collectStylesheetFiles(app?.css ?? []));
  for (const href of app?.js ?? []) loaded.add(href);

  return {
    css: css.filter((href) => !loaded.has(href)),
    js: js.filter((href) => !loaded.has(href)),
  };
}

/**
 * The browser build of a manifest, as the server reads it. `moved` are the chunks the build moved into the server: one of
 * them loads a public chunk of `PAGE_CHUNKS` from the folder of its page too, so the server also serves there a module
 * that re-exports each public chunk of the folder, and the browser runs one copy of it.
 */
export function toClientBuild(
  manifest: ClientManifest,
  { entry, app }: { entry: string; app: string },
  moved: Readonly<Record<string, () => Promise<string>>> = {},
): ClientBuild {
  const isPrivate = (url: string) => Object.hasOwn(moved, parsePageChunkFile(url) ?? "");
  const privateModules = { ...moved };

  if (Object.keys(moved).length > 0) {
    for (const chunk of manifest.chunks) {
      const url = chunk[0];
      const file = parsePageChunkFile(url);
      if (file === undefined || isPrivate(url)) continue;

      const from = JSON.stringify(url);
      const reexportDefault = chunk[4] ? `export { default } from ${from};\n` : "";
      privateModules[file] = async () => `export * from ${from};\n${reexportDefault}`;
    }
  }

  /**
   * The chunks of `PAGE_CHUNKS` that a private chunk loads from the folder of its URL: those it imports through
   * private chunks, since a public one loads its imports from the public output, and with `lazy`, every one it reaches
   * with imports and `import()`, since Vite preloads those from the folder of the importing chunk.
   */
  const collectPrivateFiles = (at: number, lazy: boolean) => {
    const files = new Set<string>();
    const visit = (i: number) => {
      const [url, , imports, dynamicImports] = manifest.chunks[i]!;
      const file = parsePageChunkFile(url);
      if (file === undefined || files.has(file)) return;
      files.add(file);

      if (!lazy && !isPrivate(url)) return;
      for (const next of imports) visit(next);
      if (lazy) {
        for (const next of dynamicImports) visit(next);
      }
    };

    visit(at);
    return files;
  };

  const known = new Map<number, ModuleFiles>();
  const entryChunk = manifest.modules[entry];
  const entryUrl = entryChunk === undefined ? "" : (manifest.chunks[entryChunk]?.[0] ?? "");

  return {
    entry: entryUrl,
    app,
    async getModuleFiles(module) {
      const at = manifest.modules[module];
      if (at === undefined) return;

      const cached = known.get(at);
      if (cached) return cached;

      // The stylesheets of the imports come first, as Vite orders those of a chunk.
      const css = new Set(manifest.css);
      const js = new Set<string>();
      const visit = (i: number) => {
        const [url, styles, imports] = manifest.chunks[i]!;
        if (js.has(url)) return;

        js.add(url);
        for (const next of imports) visit(next);
        for (const style of styles) css.add(style);
      };

      visit(at);

      const url = manifest.chunks[at]![0];
      const files: ModuleFiles = {
        url,
        css: [...css].map((href) => ({ href })),
        js: [...js].filter((each) => !isPrivate(each)),
      };

      if (isPrivate(url)) {
        const loaded = collectPrivateFiles(at, false);
        files.private = [...loaded];
        files.lazy = [];
        for (const file of collectPrivateFiles(at, true)) {
          if (!loaded.has(file)) files.lazy.push(file);
        }
      }

      known.set(at, files);
      return files;
    },
    // A chunk outside `PAGE_CHUNKS` is always a file of the public output.
    findUnusedPageChunks(modules) {
      const loaded = new Set<number>();
      const load = (i: number) => {
        if (loaded.has(i)) return;
        loaded.add(i);

        const [, , imports, dynamicImports] = manifest.chunks[i]!;
        for (const next of imports) load(next);
        for (const next of dynamicImports) load(next);
      };

      const pageChunks: number[] = [];
      for (const [i, [url]] of manifest.chunks.entries()) {
        if (parsePageChunkFile(url) === undefined) load(i);
        else pageChunks.push(i);
      }

      for (const module of modules) {
        const at = manifest.modules[module];
        if (at !== undefined) load(at);
      }

      const unused: string[] = [];
      for (const i of pageChunks) if (!loaded.has(i)) unused.push(manifest.chunks[i]![0]);

      return unused;
    },
    privateModules,
  };
}
