import { toReservedPath } from "../routes/paths";

export const PAGE_CHUNKS = toReservedPath("/m/").slice(1);

export const PRIVATE_MODULES = toReservedPath("/p-");

const PAGE_CHUNK = new RegExp(`/${PAGE_CHUNKS}([^/]+)$`);

export const parsePageChunkFile = (url: string) => PAGE_CHUNK.exec(url)?.[1];

function encodeBase64Url(text: string): string {
  const base64 = btoa(String.fromCharCode(...new TextEncoder().encode(text)));
  return base64.replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decodeBase64Url(encoded: string): string {
  const binary = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function formatPrivateModuleUrl(base: string, page: string, file: string): string {
  return `${base}${PRIVATE_MODULES.slice(1)}${encodeBase64Url(page)}/${file}`;
}

export function parsePrivateModuleKey(key: string): string | undefined {
  if (!/^[\w-]+$/.test(key)) return;

  try {
    const page = decodeBase64Url(key);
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

export interface ClientManifest {
  chunks: [
    url: string,
    css: string[],
    imports: number[],
    dynamicImports: number[],
    exportsDefault: boolean,
  ][];
  modules: Record<string, number>;
  css: string[];
}

function collectBodyFiles(files: ModuleFiles, module: string): { css: Stylesheet[]; js: string[] } {
  const folder = module.slice(0, module.lastIndexOf("/") + 1);
  const own = files.private?.map((file) => folder + file) ?? [module];

  return { css: files.css, js: [...own, ...files.js] };
}

const collectStylesheetFiles = (css: readonly Stylesheet[]) =>
  css.flatMap((each) => ("href" in each ? [each.href] : []));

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

  for (const files of [...ofBodies, ...ofModules]) {
    for (const href of files?.js ?? []) js.add(href);
  }

  return { entry: build.entry, css: [...css.values()], js: [...js] };
}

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

export function toClientBuild(
  manifest: ClientManifest,
  { entry, app }: { entry: string; app: string },
  moved: Readonly<Record<string, () => Promise<string>>> = {},
): ClientBuild {
  const isPrivate = (url: string) => Object.hasOwn(moved, parsePageChunkFile(url) ?? "");
  const privateModules = { ...moved };

  if (Object.keys(moved).length > 0) {
    for (const [url, , , , exportsDefault] of manifest.chunks) {
      const file = parsePageChunkFile(url);
      if (file === undefined || isPrivate(url)) continue;

      const from = JSON.stringify(url);
      const reexportDefault = exportsDefault ? `export { default } from ${from};\n` : "";
      privateModules[file] = async () => `export * from ${from};\n${reexportDefault}`;
    }
  }

  const collectPrivateFiles = (at: number, followDynamicImports: boolean) => {
    const files = new Set<string>();
    const visit = (i: number) => {
      const [url, , imports, dynamicImports] = manifest.chunks[i]!;
      const file = parsePageChunkFile(url);
      if (file === undefined || files.has(file)) return;
      files.add(file);

      if (!followDynamicImports && !isPrivate(url)) return;
      for (const next of imports) visit(next);
      if (followDynamicImports) {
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
