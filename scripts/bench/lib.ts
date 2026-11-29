// What the two ports share: files, the Markdown of both tools, and the files of a site around its pages.
import { cpSync, mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";

const VUESHO = path.resolve(import.meta.dirname, "../../packages/vuesho");

export function write(file: string, content: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
}

export function copy(from: string, to: string): void {
  mkdirSync(path.dirname(to), { recursive: true });
  cpSync(from, to, { recursive: true });
}

/** The files of a folder, recursively, as paths from it, without the folders that `skip` returns true for. */
export function* filesOf(
  dir: string,
  skip: (name: string) => boolean = () => false,
  rel = "",
): Generator<string> {
  for (const name of readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    const relative = rel ? `${rel}/${name}` : name;
    if (statSync(file).isDirectory()) {
      if (!skip(name)) yield* filesOf(file, skip, relative);
    } else yield relative;
  }
}

/** Splits the YAML frontmatter off a source. */
export function splitFrontmatter(source: string): { yaml: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return { yaml: "", body: source };
  return { yaml: match[1]!, body: source.slice(match[0].length) };
}

/** An attribute value in double quotes, for a Vue template: `"` and `&` as character references. */
export const attribute = (value: unknown): string =>
  `"${String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`;

/** Links the packages of a site, by name, to their folders. */
function linkModules(site: string, modules: Record<string, string>): void {
  for (const [name, target] of Object.entries(modules)) {
    mkdirSync(path.dirname(path.join(site, "node_modules", name)), { recursive: true });
    symlinkSync(target, path.join(site, "node_modules", name));
  }
}

/** The options of `writeVueshoSite()`. */
interface VueshoSiteOptions {
  /** The name of the site, in its config. */
  name: string;
  /** The description of the site, in its config. */
  description: string;
  /** The lines of the comment on the dead links of the site, above the option that reports them. */
  deadLinks: string[];
  /** Whether the pages write `[step]` headings, which need the plugin of steps. */
  steps?: boolean;
  /** The module that gives the ids of headings, as `markdown.slug` of the config. */
  slug?: string;
  /** Other packages of the site, by name, and the folders they link to. */
  modules?: Record<string, string>;
}

/**
 * Writes the files of a site of Vuesho around its pages and its components in `src/components/content/`: the config
 * with the recommended preset, and the plugin of `[step]` headings for a site that writes them, the manifest, and the
 * packages, linked: `vuesho` to the package of this repository, so the site builds with it as it is built, and the
 * others of `modules`. The Vite config is the port's.
 */
export function writeVueshoSite(
  site: string,
  { name, description, deadLinks, steps = false, slug, modules = {} }: VueshoSiteOptions,
): void {
  write(
    path.join(site, "vuesho.config.ts"),
    `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
${steps ? 'import { stepsPlugin } from "vuesho/markdown";\n' : ""}
const docs = defineDocs();

export default createSite(docs.toSource())
  .plugins(
    recommendedPreset({
${deadLinks.map((line) => `      // ${line}`).join("\n")}
      linkValidation: { report: (links) => console.warn(\`\${links.length} dead links\`) },
    }),${steps ? "\n    stepsPlugin()," : ""}
  )
  .config({ site: { name: ${JSON.stringify(name)}, description: ${JSON.stringify(description)} }${slug ? `, markdown: { slug: ${JSON.stringify(slug)} }` : ""} });
`,
  );
  write(
    path.join(site, "package.json"),
    JSON.stringify({ name: path.basename(site), private: true, type: "module" }, null, 2),
  );
  linkModules(site, {
    vuesho: VUESHO,
    vue: path.join(VUESHO, "node_modules/vue"),
    vite: path.join(VUESHO, "node_modules/vite"),
    ...modules,
  });
}

/** The options of `writeVitepressSite()`. */
interface VitepressSiteOptions {
  /** The names of the components of `.vitepress/components`. */
  components: string[];
  /** The folder of an install of VitePress, which `node_modules` links to. */
  modules: string;
  /** Further import lines of the theme. */
  imports?: string[];
  /** Further lines of the theme's `enhanceApp()`. */
  enhance?: string[];
}

/**
 * Writes the theme of a site of VitePress, which registers the components of `.vitepress/components` by their names on
 * the default theme, and its manifest, with `node_modules` linked to an install of VitePress.
 */
export function writeVitepressSite(
  site: string,
  { components, modules, imports = [], enhance = [] }: VitepressSiteOptions,
): void {
  write(
    path.join(site, "docs/.vitepress/theme/index.ts"),
    `import DefaultTheme from "vitepress/theme";
${[...imports, ...components.map((component) => `import ${component} from "../components/${component}.vue";`)].join("\n")}

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
${[...components.map((component) => `app.component("${component}", ${component});`), ...enhance].map((line) => `    ${line}`).join("\n")}
  },
};
`,
  );
  write(
    path.join(site, "package.json"),
    JSON.stringify({ name: path.basename(site), private: true, type: "module" }, null, 2),
  );
  symlinkSync(modules, path.join(site, "node_modules"));
}
