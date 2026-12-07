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

export function* filesOf(
  dir: string,
  skipFolder: (name: string) => boolean = () => false,
  rel = "",
): Generator<string> {
  for (const name of readdirSync(dir).sort()) {
    const file = path.join(dir, name);
    const relative = rel ? `${rel}/${name}` : name;
    if (statSync(file).isDirectory()) {
      if (!skipFolder(name)) yield* filesOf(file, skipFolder, relative);
    } else yield relative;
  }
}

export function splitFrontmatter(source: string): { yaml: string; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return { yaml: "", body: source };
  return { yaml: match[1]!, body: source.slice(match[0].length) };
}

export const attribute = (value: unknown): string =>
  `"${String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"`;

function linkModules(site: string, modules: Record<string, string>): void {
  for (const [name, target] of Object.entries(modules)) {
    mkdirSync(path.dirname(path.join(site, "node_modules", name)), { recursive: true });
    symlinkSync(target, path.join(site, "node_modules", name));
  }
}

interface VueshoSiteOptions {
  name: string;
  description: string;
  deadLinks: string[];
  steps?: boolean;
  slug?: string;
  modules?: Record<string, string>;
}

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

interface VitepressSiteOptions {
  components: string[];
  modules: string;
  imports?: string[];
  enhance?: string[];
}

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
