// An ambient declaration can't be imported, so it is referenced, for every program that checks this module, like
// the tests of another package, which reach it through `test/`.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="../../vite/virtual.d.ts" />
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { exactRegex } from "@rolldown/pluginutils";
import { normalizePath, type Plugin } from "vite";
import { getErrorDetail, VueshoError, warn } from "../../site/error";
import { createRunCache, runModule } from "../../vite/config";
import type { Project } from "../../vite/state";
import { isComponent } from "../../vue-template";
import type { Slug } from "../heading-ids";
import {
  COMPONENTS_DIR,
  generateComponentImports,
  PAGE_COMPONENTS_FILE,
  type ComponentMap,
  type ComponentSource,
} from "../page-components";
import { loadTemplateCompiler } from "./component";
import { ifExists } from "../../site/file-path";

function toRootPath(root: string, file: string) {
  const relative = normalizePath(path.relative(root, file));
  return relative.startsWith("../") ? normalizePath(file) : `/${relative}`;
}

const COMPONENTS_ID = "virtual:vuesho/components";

/** A file of a folder of components: a component of Vue, or a module whose default export is one. */
const COMPONENT_FILE = /^(.*)\.(vue|[jt]sx?)$/;

/**
 * The components of the pages by name, which a page compiles with, so it imports those it uses and leaves the elements
 * nothing replaces as elements, which Vue hoists. A collection's folder wins over the site's folder, which wins over the
 * plugins, where a later plugin's component wins, over the built-ins of `core:markdown`.
 */
export function createPageComponents(project: () => Project) {
  /** The components of each folder by name. A file added to one or removed restarts the dev server (`hasFolder()`). */
  const folders = new Map<string, Map<string, ComponentSource>>();

  /** A lowercase name that isn't an element would replace nothing. */
  function checkName(name: string, subject: string) {
    if (isComponent(name) || loadTemplateCompiler().isNativeTag(name)) return;
    throw new VueshoError(
      `${subject} is named "${name}", which a page can't use: name a component with a capital, like "Badge", or after the element of Markdown it replaces, like "blockquote".`,
    );
  }

  async function readFolder(dir: string): Promise<Map<string, ComponentSource>> {
    const known = folders.get(dir);
    if (known) return known;

    const { root } = project();
    const found = new Map<string, ComponentSource>();
    const entries = (await ifExists(readdir(dir, { withFileTypes: true }))) ?? [];

    for (const entry of entries) {
      const name = COMPONENT_FILE.exec(entry.name)?.[1];
      if (name === undefined || entry.isDirectory()) continue;

      const file = normalizePath(path.join(dir, entry.name));
      checkName(name, `The component "${toRootPath(root, file)}"`);

      const other = found.get(name);
      if (other) {
        throw new VueshoError(
          `"${toRootPath(root, other.from)}" and "${toRootPath(root, file)}" are both the component "${name}": keep one.`,
        );
      }

      found.set(name, { from: file, export: "default" });
    }

    folders.set(dir, found);
    return found;
  }

  /** The components of the pages of the site, or of a collection with its folder. */
  async function resolve(folder?: string): Promise<Map<string, ComponentSource>> {
    const { root, config } = project();
    const resolved = new Map<string, ComponentSource>();

    for (const [name, { plugin, module }] of (await config.getBuildPlugins()).components) {
      checkName(name, `The component \`components.${name}\` of the plugin "${plugin}"`);
      const from = module.startsWith("/") ? normalizePath(path.join(root, module)) : module;
      resolved.set(name, { from, export: name });
    }

    for (const dir of [path.join(root, COMPONENTS_DIR), folder]) {
      if (dir === undefined) continue;
      for (const [name, source] of await readFolder(normalizePath(dir))) resolved.set(name, source);
    }

    return resolved;
  }

  /** The components of every page: the site's, with those of the folders of the collections. */
  async function resolveAll(): Promise<ComponentMap> {
    const all = await resolve();
    for (const { pages } of await project().config.getCollections()) {
      if (!pages?.components) continue;
      for (const [name, source] of await readFolder(normalizePath(pages.components)))
        all.set(name, source);
    }

    return all;
  }

  /** Writes the components of the pages for the type check, which can't run the config. */
  async function write() {
    const file = path.join(project().root, PAGE_COMPONENTS_FILE);
    try {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, `${JSON.stringify(Object.fromEntries(await resolveAll()), null, 2)}\n`);
    } catch (error) {
      warn(
        `The components of the pages for the type check fail to write to "${PAGE_COMPONENTS_FILE}": ${getErrorDetail(error)}`,
      );
    }
  }

  // The server's Markdown forms write a component by its name.
  const plugin: Plugin = {
    name: "vuesho:components",
    resolveId: { filter: { id: exactRegex(COMPONENTS_ID) }, handler: (id) => `\0${id}` },
    load: {
      filter: { id: exactRegex(`\0${COMPONENTS_ID}`) },
      async handler() {
        const imports: [string, ComponentSource][] = [];
        const names: string[] = [];

        for (const [name, source] of await resolveAll()) {
          const local = `_${imports.length}`;
          imports.push([local, source]);
          names.push(`${JSON.stringify(name)}: ${local}`);
        }

        return `${generateComponentImports(imports)}\nexport default { ${names.join(", ")} };\n`;
      },
    },
  };

  return { plugin, resolve, write, hasFolder: (dir: string) => folders.has(dir) };
}

export type PageComponents = ReturnType<typeof createPageComponents>;

/**
 * The build runs the module of a page's options for the ids of its headings, and the page imports it for the ids of
 * headings with values. A collection's `markdown` names its own, and the site's `markdown` gives the default, as for its other options.
 *
 * The options name it by its path, since the browser imports it, while the rest of `markdown` holds values that the
 * build evaluates in Node, which a page can't import. Fumadocs gives the same choice two options of `remarkHeading`:
 * `slug`, the function of the build, and `slugImportSource`, the module of pages.
 */
export function createSlugModules(project: () => Project) {
  const runSlugModule = (option: string) =>
    createRunCache(async () => {
      const own = path.resolve(project().root, option);
      if (!(await ifExists(stat(own)))) {
        throw new VueshoError(
          `\`slug\` of \`markdown\` names "${option}", which doesn't exist: give the path of a module from the root of the project, like "src/slug.ts".`,
        );
      }

      const { module, dependencies } = await runModule<{ default?: unknown }>(project().run, own);
      if (typeof module.default !== "function") {
        throw new VueshoError(
          `The module of \`slug\` of \`markdown\`, "${toRootPath(project().root, own)}", has no function as its default export: export one that gives the id of a heading from its text, like \`export default (text) => text.toLowerCase()\`.`,
        );
      }

      const slug = { module: toRootPath(project().root, own), slug: module.default as Slug };
      return { slug, inputs: [normalizePath(own), ...dependencies] };
    });

  const runs = new Map<string, ReturnType<typeof runSlugModule>>();

  return {
    load(option: string | undefined) {
      if (option === undefined) return;

      let own = runs.get(option);
      if (!own) {
        own = runSlugModule(option);
        runs.set(option, own);
      }

      return own.get();
    },
    invalidate(file: string) {
      for (const own of runs.values()) own.invalidate(file);
    },
  };
}

export type SlugModule = ReturnType<typeof createSlugModules>;
