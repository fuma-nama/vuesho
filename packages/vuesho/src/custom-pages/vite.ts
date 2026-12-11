import { createHash } from "node:crypto";
import { readdir, readFile, realpath } from "node:fs/promises";
import path from "node:path";
import { exactRegex } from "@rolldown/pluginutils";
import { normalizePath, type Plugin } from "vite";
import { isPageFile, toRoutePath } from "../routes/paths";
import { ifExists } from "../site/file-path";
import { validateRoute } from "../routes/routes";
import { VueshoError } from "../site/error";
import { toRootId, PREFIX, scanPattern, type Project, type State } from "../vite/state";
import {
  checkNoDefinePage,
  hasServerImports,
  PAGE_QUERY,
  generatePageOptionsModule,
  stripDefinePage,
} from "./define-page";

export async function scanPages(
  dir: string,
  root: string,
): Promise<{ path: string; file: string }[]> {
  const pages: { path: string; file: string }[] = [];

  for (const own of (await ifExists(readdir(dir, { recursive: true }))) ?? []) {
    const entry = normalizePath(own);
    if (!isPageFile(entry)) continue;

    const at = normalizePath(path.relative(root, path.join(dir, entry)));
    if (/[?#%]/.test(entry)) {
      throw new VueshoError(
        `The page "${at}" has "?", "#" or "%" in its path, which Vite reads as a query, a hash or an escape, so it can't load the file: rename it.`,
      );
    }

    const route = { path: toRoutePath(entry) };
    validateRoute(route, `The page "${at}"`);
    pages.push({ path: route.path, file: normalizePath(path.join(dir, entry)) });
  }

  return pages.sort((a, b) => {
    if (a.path === b.path) return 0;
    return a.path < b.path ? -1 : 1;
  });
}

export async function listScannedPages({ root, pagesDir }: Project): Promise<string[]> {
  const scanned: string[] = [];

  for (const { file } of await scanPages(pagesDir, root)) {
    let ofServer: boolean;
    try {
      ofServer = hasServerImports(await readFile(file, "utf8"), file);
    } catch {
      ofServer = true;
    }

    if (!ofServer) scanned.push(scanPattern(root, file));
  }

  return scanned;
}

export function customPagesPlugin({ getProject: use }: State): Plugin {
  let dev = false;
  const loaded = new Map<string, string>();
  const compiled = new Map<
    string,
    { source: string; out: ReturnType<typeof generatePageOptionsModule> }
  >();
  const compilePageOptions = (file: string, source: string) => {
    const known = compiled.get(file);
    if (known?.source === source) return known.out;

    const out = generatePageOptionsModule(source, file, { dev });
    compiled.set(file, { source, out });
    return out;
  };

  const isPage = (file: string) => {
    const dir = `${normalizePath(use().pagesDir)}/`;
    return file.startsWith(dir) && isPageFile(file.slice(dir.length));
  };

  return {
    name: "vuesho:pages",
    enforce: "pre",
    configResolved(config) {
      dev = config.command === "serve";
    },
    async hotUpdate({ type, file, modules, read }) {
      const graph = this.environment.moduleGraph;

      if (type !== "update") {
        if (!isPage(file)) return;

        for (const name of ["routes", "pages"]) {
          const mod = graph.getModuleById(`\0${PREFIX}${name}`);
          if (mod) graph.invalidateModule(mod);
        }

        this.environment.hot.send({ type: "full-reload" });
        return;
      }

      const before = loaded.get(file);
      if (before === undefined || modules.length === 0) return;

      const changed = await compilePageOptions(file, await read()).then(
        ({ code }) => code !== before,
        () => true,
      );
      if (!changed) return;

      if (this.environment.name === "client") {
        this.environment.hot.send({ type: "full-reload" });
        return;
      }

      const list = graph.getModuleById(`\0${PREFIX}pages`);
      if (list) graph.invalidateModule(list);
    },
    resolveId: {
      filter: { id: [exactRegex(`${PREFIX}routes`), exactRegex(`${PREFIX}pages`)] },
      handler: (id) => `\0${id}`,
    },
    load: {
      filter: {
        id: [
          exactRegex(`\0${PREFIX}routes`),
          exactRegex(`\0${PREFIX}pages`),
          new RegExp(`\\?${PAGE_QUERY}$`),
        ],
      },
      async handler(id) {
        if (id.endsWith(`?${PAGE_QUERY}`)) {
          const file = id.slice(0, -PAGE_QUERY.length - 1);
          this.addWatchFile(file);

          const out = await compilePageOptions(file, await readFile(file, "utf8"));
          loaded.set(file, out.code);

          return out as never;
        }

        const { root, pagesDir } = use();

        if (id === `\0${PREFIX}routes`) {
          const pages = await scanPages(pagesDir, root);
          const routes = pages.map(
            (page) =>
              `{ path: ${JSON.stringify(page.path)}, component: () => import(${JSON.stringify(page.file)}) }`,
          );

          return `export const routes = [\n${routes.join(",\n")}\n];\n`;
        }

        if (this.environment.config.consumer === "client") {
          this.error(
            new VueshoError(
              "`virtual:vuesho/pages` has the options of the pages, for the server only.",
            ),
          );
        }

        const { preserveSymlinks } = this.environment.config.resolve;
        const pages = await scanPages(pagesDir, root);
        const hash = createHash("sha256");
        let code = "";
        const list: string[] = [];

        for (const [i, page] of pages.entries()) {
          code += `import options${i}, { imports as imports${i} } from ${JSON.stringify(`${page.file}?${PAGE_QUERY}`)};\n`;

          // By its real path, as Vite names the module: `pagesDir` is kept as the root has it, since `isPage()`
          // compares it with the paths of the watcher, which can go through a link.
          const fromRoot = toRootId(root, preserveSymlinks ? page.file : await realpath(page.file));

          list.push(
            `{ file: ${JSON.stringify(fromRoot)}, path: ${JSON.stringify(page.path)}, options: () => options${i} }`,
          );

          const source = await readFile(page.file, "utf8");
          const options = await compilePageOptions(page.file, source).catch(() => undefined);
          hash.update(JSON.stringify([fromRoot, page.path, options?.code ?? null]));
        }

        const version = JSON.stringify(hash.digest("hex").slice(0, 16));
        const imports = pages.map((_, i) => `...imports${i}`).join(", ");
        return `${code}export const pages = [\n${list.join(",\n")}\n];\nexport const version = ${version};\nexport const imports = [${imports}];\n`;
      },
    },
    transform: {
      filter: {
        id: { include: [/\.(vue|[cm]?[jt]s)$/], exclude: [/\/node_modules\//] },
        code: "definePage",
      },
      handler(source, id) {
        if (isPage(id)) return stripDefinePage(source, id);
        checkNoDefinePage(source, id);
      },
    },
  };
}
