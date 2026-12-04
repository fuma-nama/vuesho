import { realpathSync } from "node:fs";
import { chmod, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { build, createServer, type Plugin } from "vite";
import { beforeAll, describe, expect, onTestFinished, test, vi } from "vitest";
import {
  createProjectBuilder,
  groupCleanup,
  listenDev,
  startDev,
  writeProject,
  type Cleanup,
} from "@vuesho/testing/project";
import { withNodeStackTraces } from "../stack-traces";
import { clearGitEnv } from "@vuesho/testing/files";

/**
 * Records what the plugins of `vuesho()` compile each module to, before Vite's own plugins change it, like the one
 * that expands `import.meta.glob`. A plugin listed after theirs with the same `enforce` runs after them.
 */
function recorder() {
  const codes = new Map<string, string>();
  const plugin: Plugin = {
    name: "test:recorder",
    enforce: "pre",
    transform(code, id) {
      codes.set(`${this.environment.name} ${id}`, code);
    },
  };
  return { plugin, codes };
}

/** The module that gives the collections of the server their files, which imports the files of the collections. */
const COLLECTIONS = "\0vuesho:collections";

/**
 * Whether a module is the one of a file that the site imports: a file of a collection is a module of each collection
 * that lists it, with the query of the collection, which `collection` names when the file is in several, and `?vuesho-data`
 * asks for the module of its data. A part of the page, like its outputs, has a query of its own.
 */
function isModuleOf(id: string, name: string, collection?: string) {
  const [file, query] = name.split("?");
  const [own, ownQuery] = id.split("?");
  const params = new URLSearchParams(ownQuery);
  return (
    own === file &&
    params.has("collection") &&
    [...params.keys()].every((key) => key === "collection" || key === "vuesho-data") &&
    params.has("vuesho-data") === (query === "vuesho-data") &&
    (collection === undefined || params.get("collection") === collection)
  );
}

/** The one module of `ids` that `isModuleOf()` finds, or the file itself, as a module of no collection. */
function moduleOf(ids: Iterable<string>, name: string, collection?: string) {
  const found = [...ids].filter((id) => isModuleOf(id, name, collection));
  if (found.length > 1) throw new Error(`${name} is in several collections: name one.`);
  return found[0] ?? name;
}

/** Starts the dev server of a project. Vite names its modules by the real path of the project. */
async function dev(project: string, cleanup?: Cleanup) {
  const root = realpathSync(project);
  const { plugin, codes } = recorder();
  const server = await startDev(project, undefined, { plugins: [plugin], cleanup });
  // The server environment runs the app of the site, which imports the config, the data and the pages.
  const ssr = server.environments.ssr!;
  const collections = async () => {
    await ssr.transformRequest("#vuesho/collections");
    return codes.get(`ssr ${COLLECTIONS}`)!;
  };
  /** The id of the module of a file of the project in the graph of the server (`toModuleId()`). */
  const knownId = (name: string, collection?: string) => {
    const file = path.join(root, name.split("?")[0]!);
    // A file that Tailwind CSS reads the classes of is also an entry without an id.
    const ids: string[] = [];
    for (const { id } of ssr.moduleGraph.getModulesByFile(file) ?? []) if (id) ids.push(id);
    return moduleOf(ids, path.join(root, name), collection);
  };
  /**
   * The id of the module of a file of the project, which the globs of the collections import. A file added since the
   * module of the collections loaded is in its globs once it loads again, as Vite's watcher has it load again.
   */
  const idOf = async (name: string, collection?: string) => {
    await collections();
    const known = knownId(name, collection);
    if (known !== path.join(root, name)) return known;
    const own = ssr.moduleGraph.getModuleById(COLLECTIONS);
    if (own) ssr.moduleGraph.invalidateModule(own);
    await collections();
    return knownId(name, collection);
  };
  const urlOf = async (name: string, collection?: string) =>
    `/${path.relative(root, await idOf(name, collection))}`;
  return {
    server,
    /** The data module of a file of a collection, as the server loads it. */
    async data(file: string, collection?: string) {
      const loaded = await ssr.pluginContainer.load(await idOf(`${file}?vuesho-data`, collection));
      return typeof loaded === "object" ? loaded?.code : loaded;
    },
    /** The module of a page for the server. */
    page: async (file: string, collection?: string) =>
      (await ssr.transformRequest(await urlOf(file, collection)))!.code,
    /** The module that gives the collections of the server their files. */
    collections,
    /**
     * The files whose change compiles a module of the server again, relative to the project when they are in it. Vite
     * records the files that loading a module reads once the module is in its graph, so the server first imports the
     * module of the collections, which imports the data of their files, as a site does.
     */
    async dependencies(url: string) {
      const id = await idOf(url);
      await ssr.transformRequest(await urlOf(url));
      return [...ssr.moduleGraph.getModuleById(id)!.importedModules]
        .map((module) => module.file!)
        .map((dependency) =>
          dependency.startsWith(root) ? path.relative(root, dependency) : dependency,
        )
        .sort();
    },
    /** Whether the server holds the module of a page, which a change of a file it depends on drops. */
    isCompiled: (file: string, collection?: string) =>
      ssr.moduleGraph.getModuleById(knownId(file, collection))?.transformResult != null,
    /**
     * Tells the server that a file changed, as Vite does when its watcher reports one (`onFileChange` of its server):
     * the hooks of the change, which Vite awaits, then the modules of the file dropped. The server of the tests runs
     * without a watcher and without HMR, so the test awaits the steps rather than the event.
     */
    async changed(file: string) {
      const changed = path.join(root, file);
      await server.environments.client.pluginContainer.watchChange(changed, { event: "update" });
      for (const environment of Object.values(server.environments))
        environment.moduleGraph.onFileChange(changed);
    },
  };
}

/** Creates the builder of a project, which runs the config of Vuesho for a build. */
async function buildOf(root: string) {
  const { plugin, codes } = recorder();
  const builder = await createProjectBuilder(root, undefined, { plugins: [plugin] });
  // The modules are named by the real path of the project, which is the root unless it is a link.
  const real = builder.config.root;
  const input = builder.environments.client!.config.build.rolldownOptions.input as Record<
    string,
    string
  >;
  const entries = Object.values(input).slice(1);
  return {
    builder,
    /** The modules of the pages among the entries of the browser build, relative to the project. */
    entries: entries.map((id) => path.relative(real, id)),
    /** The files of the pages among the entries of the browser build, relative to the project. */
    pages: entries.map((id) => path.relative(real, id.split("?")[0]!)),
    /**
     * What the plugins of `vuesho()` compiled the module of a file of the project to (`toModuleId()`) in an environment, in
     * the last build.
     */
    compiled(environment: string, file: string, collection?: string) {
      const ids = [...codes.keys()].flatMap((key) =>
        key.startsWith(`${environment} `) ? [key.slice(environment.length + 1)] : [],
      );
      return codes.get(`${environment} ${moduleOf(ids, path.join(real, file), collection)}`);
    },
    /** Builds the server's environment, and returns its module that gives the collections their files. */
    async collections() {
      await builder.build(builder.environments.ssr!);
      return codes.get(`ssr ${COLLECTIONS}`)!;
    },
  };
}

/**
 * Runs a test concurrently with the others, since closing a dev server waits about half a second for Nitro's worker.
 * The test takes `expect`, `onTestFinished`, `writeProject` and `dev` from its context, as the global ones can't tell
 * which concurrent test is running, so its projects are removed and its servers closed when it ends.
 *
 * A test that builds a site, spies on `console` or stubs the environment runs alone, with `test`. Every instance of
 * `@vitejs/plugin-vue` in the process shares its caches of compiled components (`descriptorCache.ts` and `script.ts`
 * of its source), and a build compiles the `.vue` files of the UI with other options than a dev server. Beside the dev
 * servers, a build failed with `MISSING_EXPORT` for one of those files in 4 of 5 shuffled runs.
 */
const it = test.extend<{ cleanup: Cleanup; writeProject: typeof writeProject; dev: typeof dev }>({
  cleanup: async ({ onTestFinished }, use) => {
    await use((undo) =>
      onTestFinished(async () => {
        await undo();
      }),
    );
  },
  writeProject: async ({ cleanup }, use) => {
    await use((files) => writeProject(files, cleanup));
  },
  dev: async ({ cleanup }, use) => {
    await use((project) => dev(project, cleanup));
  },
}).concurrent;

const schemaCode = (fields: string) => `{
  "~standard": {
    version: 1,
    vendor: "test",
    validate(value) {
      ${fields}
    },
  },
}`;

/**
 * A markdown-it plugin that adds a comment with its name, which tells the options a file was compiled with. The module of
 * the page renders it as a comment node with the text `marker <name>`.
 */
const marker = (name: string) =>
  `(md) => md.core.ruler.push("marker", (state) => { const token = new state.Token("html_block", "", 0); token.content = "<!--marker ${name}-->"; state.tokens.push(token); })`;

const page = (frontmatter: string, body = "Text.") => `---\n${frontmatter}\n---\n\n${body}\n`;

/** A config whose collection `docs` is the content of the site, since a page compiles with the plugins of the site. */
const withSite = (config: string) =>
  `${config}\nimport { createSite } from "vuesho/config";\nexport default createSite(docs.toSource());\n`;

it("the build runs the config as written, and the server gets the files of each collection, compiled with its options", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { defineCollections, defineDocs } from "vuesho/content";
import { createSite } from "vuesho/config";
import { docsMarker } from "./markers";

const blogMarker = ${marker("blog")};
const siteMarker = ${marker("global")};

export default createSite({
  docs: defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [docsMarker] }) } }).toSource(),
  blog: defineCollections({ type: "doc", dir: "blog", markdown: () => ({ markdownItPlugins: [blogMarker] }) }).toSource(),
}).config({
  markdown: { markdownItPlugins: [siteMarker] },
});
`,
    "markers.ts": `export const docsMarker = ${marker("docs")};\n`,
    "content/index.md": page("title: Home"),
    "blog/hello.md": page("title: Hello"),
    "src/other.md": page("title: Other"),
  });
  expect((await buildOf(root)).pages).toEqual(["content/index.md", "blog/hello.md"]);

  const site = await dev(root);
  expect(await site.page("content/index.md")).toContain('"marker docs"');
  expect(await site.page("blog/hello.md")).toContain('"marker blog"');
  expect(await site.page("src/other.md")).toContain('"marker global"');

  // Each collection gets its files by what tells it from the others: its function, type, folder and patterns.
  const server = await site.collections();
  expect(server).toContain(
    `[${JSON.stringify(JSON.stringify(["defineDocs", null, null, null, null]))}, () => ({ dir: "content", absoluteDir: ${JSON.stringify(path.join(root, "content"))}, pages: { data: import.meta.glob(`,
  );
  expect(server).toContain(
    `[${JSON.stringify(JSON.stringify(["defineCollections", "doc", "blog", null]))}, () => ({ dir: "blog", absoluteDir: ${JSON.stringify(path.join(root, "blog"))}, pages:`,
  );
  // A page compiles again when a file the build evaluated changes.
  expect(await site.dependencies("content/index.md")).toEqual(
    expect.arrayContaining(["markers.ts", "vuesho.config.ts"]),
  );
});

it("the Markdown of the plugins goes before that of a collection or of the site, read once per evaluation", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { appendFileSync } from "node:fs";
import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [${marker("docs")}] }) } });
const counted = {
  name: "counted",
  // a hook that imports its syntax lazily, like a heavy plugin of markdown-it
  async markdown() {
    appendFileSync(new URL("./calls.log", import.meta.url), "call\\n");
    const { pluginMarker } = await import("./plugin-marker");
    return { markdownItPlugins: [pluginMarker] };
  },
};

export default createSite(docs.toSource())
  .plugins(counted)
  .config({ markdown: { markdownItPlugins: [${marker("global")}] } });
`,
    "content/index.md": page("title: Home"),
    "content/guide.md": page("title: Guide"),
    "src/other.md": page("title: Other"),
    "plugin-marker.ts": `export const pluginMarker = ${marker("plugin")};\n`,
  });
  const site = await dev(root);
  const markers = async (file: string) =>
    [...(await site.page(file)).matchAll(/"marker (\w+)"/g)].map((m) => m[1]);
  expect(await markers("content/index.md")).toEqual(["plugin", "docs"]);
  expect(await markers("content/guide.md")).toEqual(["plugin", "docs"]);
  expect(await markers("src/other.md")).toEqual(["plugin", "global"]);
  expect(await readFile(path.join(root, "calls.log"), "utf8")).toBe("call\n");
});

it("a collection's `markdown` receives the config's, which it builds on with a spread or leaves out, slug included, and the plugins' extensions apply to both", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs({
  docs: { markdown: (site) => ({ ...site, markdownItPlugins: [...(site.markdownItPlugins ?? []), ${marker("docs")}] }) },
});
const blog = defineCollections({ type: "doc", dir: "blog", markdown: () => ({ markdownItPlugins: [${marker("blog")}] }) });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }) })
  .plugins({ name: "syntax", markdown: () => ({ markdownItPlugins: [${marker("plugin")}] }) })
  .config({ markdown: { markdownItPlugins: [${marker("global")}], slug: "src/site-slug.ts" } });
`,
    "src/site-slug.ts": 'export default (text) => "site-" + text.toLowerCase();\n',
    "content/index.md": page("title: Home", "## Intro"),
    "blog/hello.md": page("title: Hello", "## Intro"),
  });
  const site = await dev(root);
  const docsPage = await site.page("content/index.md");
  const blogPage = await site.page("blog/hello.md");
  const markers = (code: string) => [...code.matchAll(/"marker (\w+)"/g)].map((m) => m[1]);

  expect(markers(docsPage)).toEqual(["plugin", "global", "docs"]);
  expect(docsPage).toContain("site-intro");
  expect(markers(blogPage)).toEqual(["plugin", "blog"]);
  expect(blogPage).not.toContain("site-intro");
});

it("a collection's `markdown` that isn't a function fails, naming the option and the fix", async ({
  expect,
  writeProject,
}) => {
  const root = await writeProject({
    "vuesho.config.js": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs({ docs: { markdown: { imageSize: false } } });
export default createSite(docs.toSource());
`,
    "content/index.md": page("title: Home"),
  });
  await expect(buildOf(root)).rejects.toThrow(
    "`docs.markdown` of the collection \"content\" in vuesho.config.js is no function: give a function of the config's `markdown` options that returns the collection's, like `(site) => ({ ...site, imageSize: false })`.",
  );
});

it("the pages of a collection with `components` take names from that folder first, and the others from the site's", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { defineCollections, defineDocs } from "vuesho/content";
import { createSite } from "vuesho/config";

const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "blog", components: "src/components/blog" });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }) });
`,
    "src/components/content/Note.vue": "<template><i>site</i></template>\n",
    "src/components/blog/Note.vue": "<template><i>blog</i></template>\n",
    "src/components/blog/a.vue": "<template><a><slot /></a></template>\n",
    "content/index.md": page("title: Home", "<Note />\n\n[Link](/x)"),
    "blog/hello.md": page("title: Hello", "<Note />\n\n[Link](/x)"),
  });
  const site = await dev(root);
  // A page imports each component it uses from where it lives: its collection's folder, the site's, or the built-ins.
  const imports = async (file: string) =>
    [...(await site.page(file)).matchAll(/__vite_ssr_import__\("([^"]+)"/g)]
      .map((match) => match[1]!)
      .filter((from) => /components/.test(from))
      .map((from) => from.replace(/^.*\/dist\//, "dist/"));
  expect(await imports("content/index.md")).toEqual([
    "dist/markdown/components.js",
    "/src/components/content/Note.vue",
  ]);
  expect(await imports("blog/hello.md")).toEqual([
    "/src/components/blog/a.vue",
    "/src/components/blog/Note.vue",
  ]);

  const missing = await writeProject({
    "vuesho.config.ts": `import { defineCollections } from "vuesho/content";
import { createSite } from "vuesho/config";

const blog = defineCollections({ type: "doc", dir: "blog", components: "src/nope" });

export default createSite(blog.toSource());
`,
    "blog/hello.md": page("title: Hello", "## Intro"),
  });
  await expect(buildOf(missing)).rejects.toThrow(
    '`components` of the collection "blog" in vuesho.config.ts is "src/nope", which is no folder: give the folder of the collection\'s components from the root of the project, like "src/components/blog".',
  );
});

it("the table of contents of a page renders the components of its collection's `components`, as the page does", async ({
  expect,
  writeProject,
  dev,
  cleanup,
}) => {
  const badge = (name: string) => `<template><span class="${name}"><slot /></span></template>\n`;
  const root = await writeProject({
    "vuesho.config.ts": `import { defineCollections, defineDocs } from "vuesho/content";
import { createSite } from "vuesho/config";

const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "blog", components: "src/components/blog" });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }) });
`,
    "src/components/content/Badge.vue": badge("site-badge"),
    "src/components/blog/Badge.vue": badge("blog-badge"),
    // A layout without the parts of the docs layout, which would compile much of the UI. The table of contents renders
    // in the page, with `InlineTOC`, as the docs layout renders it.
    "src/theme.ts": `import { defineTheme } from "vuesho/theme";
import Page from "./Page.vue";

export default defineTheme({ layouts: { default: Page } });
`,
    "src/Page.vue": `<script setup>
defineProps(["page"]);
</script>

<template><main><component :is="page.Content" /></main></template>
`,
    "content/index.md": page("title: Home"),
    "blog/hello.md": page(
      "title: Hello",
      "## Pricing <Badge>new</Badge>\n\n<InlineTOC defaultOpen />",
    ),
  });
  const { server } = await dev(root);
  const html = await (await fetch(new URL("/blog/hello", await listenDev(server, cleanup)))).text();
  // The heading and its entry in the table of contents both render the badge of the blog.
  const toc = /<a href="#pricing-new"[^>]*>(.*?)<\/a>/
    .exec(html)?.[1]
    ?.replace(/<!--[[\]]-->/g, "");
  expect(toc).toContain('Pricing <span class="blog-badge">new</span>');
  expect(html.match(/class="blog-badge"/g)).toHaveLength(2);
  expect(html).not.toContain("site-badge");
  // The first page of a dev server compiles every module that renders it, in about a second on an idle machine, and
  // more than five beside the other tests of the package.
});

it("the module of a page maps to no line of its Markdown, which it doesn't follow line by line", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({ "content/index.md": page("title: Home", "Text {{ 1 + 1 }}.") });
  const site = await dev(root);
  for (const environment of [site.server.environments.client!, site.server.environments.ssr!]) {
    const result = await environment.transformRequest("/content/index.md");
    const map = result!.map as { mappings: string; sources?: string[] } | null;
    expect(map?.sources ?? []).toEqual([]);
  }
});

it("validates the data of a file with the schema of its collection when it compiles", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineDocs } from "vuesho/content";

// a date from a string, as \`z.coerce.date()\` gives
const schema = ${schemaCode(`return typeof value.date === "string"
        ? { value: { title: value.title, date: new Date(value.date) } }
        : { issues: [{ message: "expected a date", path: [{ key: "date" }] }] };`)};
const docs = defineDocs({ docs: { schema } });
`),
    "content/index.md": page("title: Home\ndate: 2026-01-02"),
    "content/meta.json": '{ "title": "Docs", "pages": ["index"], "color": "red" }',
    "content/guide/meta.json": '{ "pages": "install", "defaultOpen": "yes" }',
    "content/bad.md": page("title: Bad"),
  });
  const site = await dev(root);

  expect(await site.data("content/index.md")).toBe(
    `export default { "title": "Home", "date": new Date(${Date.UTC(2026, 0, 2)}) };\n`,
  );
  // The built-in schema of `meta.json` leaves out the fields it doesn't list, as Zod does.
  expect(await site.data("content/meta.json")).toBe(
    'export default { "title": "Docs", "pages": ["index"] };\n',
  );
  await expect(site.data("content/bad.md")).rejects.toThrow(
    "[Vuesho] content/bad.md doesn't match the schema of its collection:\n  - date: expected a date",
  );
  await expect(site.data("content/guide/meta.json")).rejects.toThrow(
    [
      "[Vuesho] content/guide/meta.json doesn't match the schema of its collection:",
      "  - pages: expected a list of strings, received string",
      "  - defaultOpen: expected a boolean, received string",
    ].join("\n"),
  );

  await writeFile(path.join(root, "content/worse.md"), page("title: Worse"));
  await expect(buildOf(root)).rejects.toThrow(
    [
      "[Vuesho] content/bad.md doesn't match the schema of its collection:",
      "  - date: expected a date",
      "content/guide/meta.json doesn't match the schema of its collection:",
      "  - pages: expected a list of strings, received string",
      "  - defaultOpen: expected a boolean, received string",
      "content/worse.md doesn't match the schema of its collection:",
      "  - date: expected a date",
    ].join("\n"),
  );
});

it('a collection of `type: "meta"` has the data files of its folder, validated by its schema', async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineCollections, defineDocs } from "vuesho/content";

const author = ${schemaCode(`return typeof value.name === "string"
        ? { value: { name: value.name } }
        : { issues: [{ message: "expected a name", path: [{ key: "name" }] }] };`)};
const docs = defineDocs();
const authors = defineCollections({ type: "meta", dir: "authors", schema: author });
`),
    "content/index.md": page("title: Home"),
    "authors/fuma.json": '{ "name": "Fuma", "url": "https://fuma.dev" }',
    "authors/team/meta.ts": 'export default { name: "Team" };\n',
    "authors/bad.json": '{ "url": "https://example.com" }',
    "authors/notes.md": page("title: Notes"),
  });
  const site = await dev(root);

  // The collection has no pages, and its files are meta files.
  expect(await site.collections()).toMatch(
    /\(\) => \(\{ dir: "authors", absoluteDir: "[^"]+", meta: import\.meta\.glob\(\["\.\/\*\*\/\*\.\{json,yaml\}","\.\/\*\*\/meta\{,\.\*\}\.\{js,ts\}",/,
  );
  expect(await site.data("authors/fuma.json")).toBe('export default { "name": "Fuma" };\n');
  expect(await site.data("authors/team/meta.ts")).toBe('export default { "name": "Team" };\n');
  await expect(site.data("authors/bad.json")).rejects.toThrow(
    "[Vuesho] authors/bad.json doesn't match the schema of its collection:\n  - name: expected a name",
  );
  // A Markdown file of the folder is in no collection.
  await expect(site.data("authors/notes.md")).rejects.toThrow(
    "authors/notes.md is in no collection.",
  );
});

it("a meta file and a data file can be YAML", async ({ expect, writeProject, dev }) => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs();
const authors = defineCollections({ type: "meta", dir: "authors" });
`),
    "content/index.md": page("title: Home"),
    "content/meta.yaml": "title: Docs\npages:\n  - index\n",
    "content/guide/meta.yaml": "pages: [install\n",
    "authors/fuma.yaml": "title: Fuma\n",
  });
  const site = await dev(root);
  expect(await site.data("content/meta.yaml")).toBe(
    'export default { "title": "Docs", "pages": ["index"] };\n',
  );
  expect(await site.data("authors/fuma.yaml")).toBe('export default { "title": "Fuma" };\n');
  await expect(site.data("content/guide/meta.yaml")).rejects.toThrow("content/guide/meta.yaml");
});

test("a page validates the frontmatter fields of the plugins, whose output joins its data", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const meta = {
  "~standard": {
    version: 1,
    vendor: "test",
    validate: (value) =>
      typeof value.method === "string"
        ? { value: { method: value.method.toUpperCase() } }
        : { issues: [{ message: "expected a method", path: ["method"] }] },
    jsonSchema: { input: () => ({ $schema: "x", type: "object" }), output: () => ({ type: "object" }) },
  },
};
const docs = defineDocs();
// a schema that keeps every field, but declares none of the plugin's
const loose = defineCollections({ type: "doc", dir: "loose", schema: ${schemaCode("return { value };")} });
// a schema that declares \`_meta\` in its JSON Schema
const own = defineCollections({
  type: "doc",
  dir: "own",
  schema: {
    "~standard": {
      version: 1,
      vendor: "test",
      validate: (value) => ({ value }),
      jsonSchema: { input: () => ({ type: "object", properties: { title: {}, _meta: {} } }), output: () => ({}) },
    },
  },
});

export default createSite({
  docs: docs.toSource(),
  loose: loose.toSource(),
  own: own.toSource(),
}).plugins({ name: "meta", frontmatter: { _meta: meta } });
`,
    "content/index.md": page("title: Home\n_meta:\n  method: get"),
    "content/plain.md": page("title: Plain"),
    "content/bad.md": page("title: Bad\n_meta:\n  verb: get"),
    "loose/page.md": page("title: Page\n_meta:\n  method: get"),
    "own/page.md": page("title: Page\n_meta:\n  method: get"),
  });
  const site = await dev(root);
  expect(await site.data("content/index.md")).toBe(
    'export default { "title": "Home", "_meta": { "method": "GET" } };\n',
  );
  expect(await site.data("content/plain.md")).toBe('export default { "title": "Plain" };\n');
  await expect(site.data("content/bad.md")).rejects.toThrow(
    "[Vuesho] content/bad.md doesn't match the frontmatter fields of the plugins:\n  - _meta.method: expected a method",
  );
  expect(await site.data("loose/page.md")).toBe(
    'export default { "title": "Page", "_meta": { "method": "GET" } };\n',
  );
  // The schema of the collection declares the field, so its own value wins over the plugin's.
  expect(await site.data("own/page.md")).toBe(
    'export default { "title": "Page", "_meta": { "method": "get" } };\n',
  );

  // The JSON Schema of the pages for editors has the fields of the plugins.
  await rm(path.join(root, "content/bad.md"));
  await (await buildOf(root)).collections();
  const schema = JSON.parse(
    await readFile(path.join(root, "node_modules/.vuesho/json-schema/content.docs.json"), "utf8"),
  );
  expect(schema.properties._meta).toEqual({ type: "object" });
});

it("a later plugin's frontmatter field wins", async ({ expect, writeProject, dev }) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const field = (name) => ({
  "~standard": { version: 1, vendor: "test", validate: () => ({ value: name }) },
});
const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  { name: "a", frontmatter: { _meta: field("a") } },
  { name: "b", frontmatter: { _meta: field("b") } },
);
`,
    "content/index.md": page("title: Home\n_meta: x"),
  });
  const site = await dev(root);
  expect(await site.data("content/index.md")).toBe(
    'export default { "title": "Home", "_meta": "b" };\n',
  );
});

it("the status badges plugin declares `status`, which the default schema of a page then keeps", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { statusBadgesPlugin } from "vuesho/status-badges";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(statusBadgesPlugin());
`,
    "content/index.md": page("title: Home\nstatus: new"),
    "content/bad.md": page("title: Bad\nstatus: 1"),
  });
  const site = await dev(root);
  expect(await site.data("content/index.md")).toBe(
    'export default { "title": "Home", "status": "new" };\n',
  );
  await expect(site.data("content/bad.md")).rejects.toThrow("status: expected a string");
});

it("a schema can be a function of the file it validates", async ({ expect, writeProject, dev }) => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineDocs } from "vuesho/content";
import path from "node:path";

// the date of a post from its file name, and a check of its content
const schema = ({ path: file, source }) => (${schemaCode(`return { value: { title: value.title, date: path.basename(file).slice(0, 10), body: source.endsWith("One two three.\\n") } };`)});
const docs = defineDocs({ docs: { schema }, meta: { schema: ({ path: file }) => (${schemaCode("return { value: { title: path.basename(path.dirname(file)) } };")}) } });
`),
    "content/2026-01-02-hello.md": page("title: Hello", "One two three."),
    "content/guide/meta.json": "{}",
  });
  const site = await dev(root);
  expect(await site.data("content/2026-01-02-hello.md")).toBe(
    'export default { "title": "Hello", "date": "2026-01-02", "body": true };\n',
  );
  expect(await site.data("content/guide/meta.json")).toBe('export default { "title": "guide" };\n');
});

it("a file in two collections is a module of each, which validates and compiles with the schema and the options of each", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { defineCollections, defineDocs } from "vuesho/content";
import { createSite } from "vuesho/config";

// a post has an author, which the schema of the docs leaves out
const post = ${schemaCode(`return typeof value.author === "string"
        ? { value: { title: value.title, author: value.author } }
        : { issues: [{ message: "expected an author", path: [{ key: "author" }] }] };`)};
const docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [${marker("docs")}] }) } });
const blog = defineCollections({ type: "doc", dir: "content/blog", schema: post, markdown: () => ({ markdownItPlugins: [${marker("blog")}] }) });
const guide = defineDocs({ dir: "content/guide", docs: { files: [] }, meta: { schema: ${schemaCode("return { value: { title: value.title.toUpperCase() } };")} } });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "posts" }) });
`,
    "content/index.md": page("title: Home"),
    "content/blog/hello.md": page("title: Hello\nauthor: fuma"),
    "content/guide/meta.json": '{ "title": "Guide" }',
  });

  const build = await buildOf(root);
  // A collection is named after its folder.
  expect(build.entries).toEqual([
    "content/blog/hello.md?collection=content",
    "content/index.md?collection=content",
    "content/blog/hello.md?collection=content-blog",
  ]);
  await build.collections();
  expect(build.compiled("ssr", "content/blog/hello.md?vuesho-data", "content")).toBe(
    'export default { "title": "Hello" };\n',
  );
  expect(build.compiled("ssr", "content/blog/hello.md?vuesho-data", "content-blog")).toBe(
    'export default { "title": "Hello", "author": "fuma" };\n',
  );
  await build.builder.build(build.builder.environments.client!);
  for (const [collection, marker] of [
    ["content", "docs"],
    ["content-blog", "blog"],
  ]) {
    const code = build.compiled("client", "content/blog/hello.md", collection)!;
    expect([...code.matchAll(/"marker (\w+)"/g)].map((m) => m[1])).toEqual([marker]);
  }
  // A post without an author is a page of the docs, and not of the blog.
  await writeFile(path.join(root, "content/blog/anonymous.md"), page("title: Anonymous"));
  const site = await dev(root);
  expect(await site.data("content/blog/hello.md", "content")).toBe(
    'export default { "title": "Hello" };\n',
  );
  expect(await site.data("content/blog/hello.md", "content-blog")).toBe(
    'export default { "title": "Hello", "author": "fuma" };\n',
  );
  expect(await site.data("content/blog/anonymous.md", "content")).toBe(
    'export default { "title": "Anonymous" };\n',
  );
  await expect(site.data("content/blog/anonymous.md", "content-blog")).rejects.toThrow(
    "[Vuesho] content/blog/anonymous.md doesn't match the schema of its collection:\n  - author: expected an author",
  );
  expect(await site.data("content/guide/meta.json", "content")).toBe(
    'export default { "title": "Guide" };\n',
  );
  expect(await site.data("content/guide/meta.json", "content-guide")).toBe(
    'export default { "title": "GUIDE" };\n',
  );
  const markers = async (collection: string) =>
    [...(await site.page("content/blog/hello.md", collection)).matchAll(/"marker (\w+)"/g)].map(
      (m) => m[1],
    );
  expect(await markers("content")).toEqual(["docs"]);
  expect(await markers("content-blog")).toEqual(["blog"]);
  // A change of the file drops the module of each collection.
  const compiled = () =>
    ["content", "content-blog"].map((collection) =>
      site.isCompiled("content/blog/hello.md", collection),
    );
  expect(compiled()).toEqual([true, true]);
  await site.changed("content/blog/hello.md");
  expect(compiled()).toEqual([false, false]);
});

it("collections of the same folder are named apart in the order of the calls, also with the same files, and the server gives each its own", async ({
  expect,
  writeProject,
  dev,
  cleanup,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": `import { defineCollections, defineDocs } from "vuesho/content";
import { createSite } from "vuesho/config";

const docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [${marker("docs")}] }) } });
// the files of the default pattern, written out
const archive = defineDocs({ docs: { files: ["**/*.md"], markdown: () => ({ markdownItPlugins: [${marker("archive")}] }) } });
const authors = defineCollections({ type: "meta", dir: "content", files: ["authors/*.json"] });

export default createSite({
  docs: docs.toSource(),
  archive: archive.toSource({ baseDir: "archive" }),
  authors: authors.toSource({ baseDir: "authors" }),
});
`,
    "content/index.md": page("title: Home"),
    "content/authors/fuma.json": '{ "title": "Fuma" }',
  });
  expect((await buildOf(root)).entries).toEqual([
    "content/index.md?collection=content",
    "content/index.md?collection=content~2",
  ]);

  const site = await dev(root);
  expect(await site.data("content/authors/fuma.json", "content~3")).toBe(
    'export default { "title": "Fuma" };\n',
  );
  const origin = await listenDev(site.server, cleanup);
  const markers = async (url: string) =>
    [...(await (await fetch(new URL(url, origin))).text()).matchAll(/<!--marker (\w+)-->/g)].map(
      (m) => m[1],
    );
  expect(await markers("/")).toEqual(["docs"]);
  expect(await markers("/archive")).toEqual(["archive"]);
});

// It runs alone: it builds a site, and the stack traces of Node that it reads are global.
test("two collections of the same folder, type and patterns fail when the config runs, naming both and the fix", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { defineCollections, defineDocs } from "vuesho/content";
import { createSite } from "vuesho/config";

const blog = defineCollections({ type: "doc", dir: "blog" });
const drafts = defineCollections({ type: "doc", dir: "blog", lastModified: true });

export default createSite({ blog: blog.toSource(), drafts: drafts.toSource({ baseDir: "drafts" }) });
`,
    "blog/hello.md": page("title: Hello"),
  });
  await withNodeStackTraces(() =>
    expect(buildOf(root)).rejects.toThrow(
      '[Vuesho] vuesho.config.ts:5:16: `defineCollections()` creates a second collection of the folder "blog" with the type and the patterns of the collection "blog", which the server can\'t tell apart: give one of them other `files` patterns or another folder, or use one collection.',
    ),
  );
});

it("without a schema, the fields of `pageSchema` of Fumadocs, `draft`, `layout`, `date`, `noindex` and `colorMode`", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "content/index.md": page(
      "title: Home\ndescription: The start\nfull: true\ndraft: false\nlayout: page\ndate: 2026-01-31\nnoindex: true\ncolorMode: dark\ncolor: red",
    ),
    "content/install.md": page("description: 1\ndate: someday\ncolorMode: dim"),
  });
  const site = await dev(root);
  expect(await site.data("content/index.md")).toBe(
    `export default { "title": "Home", "description": "The start", "full": true, "draft": false, "date": new Date(${Date.UTC(2026, 0, 31)}), "layout": "page", "noindex": true, "colorMode": "dark" };\n`,
  );
  await expect(site.data("content/install.md")).rejects.toThrow(
    [
      "[Vuesho] content/install.md doesn't match the schema of its collection:",
      "  - title: expected a string, received undefined",
      "  - description: expected a string, received number",
      "  - date: expected a date, like 2026-01-31, received string",
      '  - colorMode: expected "light", "dark" or "system", received string',
    ].join("\n"),
  );
});

test("a draft is a page in development, and a build leaves it out", async () => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs();
// a schema without \`draft\`: the frontmatter decides
const blog = defineCollections({ type: "doc", dir: "blog", schema: ${schemaCode("return { value: { title: value.title } };")} });
// a schema that outputs \`draft\` decides
const notes = defineCollections({ type: "doc", dir: "notes", schema: ${schemaCode("return { value: { title: value.title, draft: value.status === 'wip' } };")} });
`),
    "content/index.md": page("title: Home"),
    "content/[lang]/next.md": page("title: Next\ndraft: true", "The secret of the next page."),
    "blog/post.md": page("title: Post\ndraft: true"),
    "notes/done.md": page("title: Done\ndraft: true"),
    "notes/wip.md": page("title: Wip\nstatus: wip"),
  });

  const site = await dev(root);
  expect(await site.collections()).not.toContain("next.md");
  expect(await site.data("content/[lang]/next.md")).toBe(
    'export default { "title": "Next", "draft": true };\n',
  );

  const build = await buildOf(root);
  expect(build.pages).toEqual(["content/index.md", "notes/done.md"]);
  const server = await build.collections();
  expect(server).toContain(String.raw`"!./\\[lang\\]/next.md"`);
  expect(server).toContain('"!./post.md"');
  expect(server).toContain('"!./wip.md"');
  expect(server).not.toContain("done.md");
});

it("a site without `vuesho.config` is a collection of `content/`, evaluated like a config", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "content/index.md": page("title: Home"),
    "content/_parts/note.md": "Included text",
  });
  expect((await buildOf(root)).pages).toEqual(["content/index.md"]);
  const site = await dev(root);
  expect(await site.collections()).toContain(
    `[${JSON.stringify(JSON.stringify(["defineDocs", null, null, null, null]))}, () => ({ dir: "content", absoluteDir:`,
  );
  await expect(site.data("content/_parts/note.md")).rejects.toThrow(
    "[Vuesho] content/_parts/note.md is in no collection.",
  );
});

it("fails on a folder that doesn't exist, naming the collection", async ({
  expect,
  writeProject,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(
      `import { defineDocs } from "vuesho/content";\nconst docs = defineDocs({ dir: "content/nope" });\n`,
    ),
  });
  await expect(buildOf(root)).rejects.toThrow(
    '[Vuesho] The collection "content-nope" of vuesho.config.ts reads the folder "content/nope", which doesn\'t exist: `dir` of `defineDocs()` is a folder from the root of the project, "content" by default.',
  );
  const empty = await writeProject({ "src/theme.ts": "" });
  await expect(buildOf(empty)).rejects.toThrow(
    'The collection "content" of virtual:vuesho/config reads the folder "content", which doesn\'t exist:',
  );
});

it("in development, a change of the config or of a module it imports compiles the files again", async ({
  expect,
  writeProject,
  dev,
}) => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineDocs } from "vuesho/content";
import { markers } from "./markers";

const docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: markers }) } });
`),
    "markers.ts": `export const markers = [${marker("first")}];\n`,
    "content/index.md": page("title: Home"),
  });
  const site = await dev(root);
  const marked = async (name: string) =>
    expect(await site.page("content/index.md")).toContain(`"marker ${name}"`);
  await marked("first");

  const edit = async (name: string, content: string, marker: string) => {
    await writeFile(path.join(root, name), content);
    await site.changed(name);
    await marked(marker);
  };
  await edit("markers.ts", `export const markers = [${marker("second")}];\n`, "second");
  // A change of a file that the evaluation didn't load evaluates nothing again, so the new `markers.ts` isn't read.
  await writeFile(
    path.join(root, "markers.ts"),
    `export const markers = [${marker("ignored")}];\n`,
  );
  await site.changed("content/index.md");
  expect(site.isCompiled("content/index.md")).toBe(false);
  await marked("second");
  await edit(
    "vuesho.config.ts",
    withSite(
      `import { defineDocs } from "vuesho/content";\nconst docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [${marker("third")}] }) } });\n`,
    ),
    "third",
  );
});

it("a root through a symlink finds its config and its pages by their real paths, as Vite names modules", async ({
  expect,
  writeProject,
  dev,
  onTestFinished,
}) => {
  const real = await writeProject({
    "vuesho.config.ts": withSite(
      `import { defineDocs } from "vuesho/content";\nconst docs = defineDocs();\n`,
    ),
    "content/index.md": page("title: Home"),
    "src/pages/about.vue": `<script setup>\nimport { definePage } from "vuesho/client";\ndefinePage({ data: { title: "About" } });\n</script>\n<template><p>About</p></template>\n`,
  });
  const link = `${real}-link`;
  await symlink(real, link);
  onTestFinished(() => rm(link));

  expect((await buildOf(link)).pages).toEqual(["content/index.md"]);
  const site = await dev(link);
  // Vite resolves the real path of the root, so the folder of the collection is the same as without the link.
  expect(await site.collections()).toContain(
    `, () => ({ dir: "content", absoluteDir: ${JSON.stringify(path.join(real, "content"))},`,
  );
  expect(await site.page("src/pages/about.vue")).not.toContain("definePage");
  expect(await site.data("content/index.md")).toBe('export default { "title": "Home" };\n');
});

it("a `vuesho.config.ts` that links to another file runs by its real path, whose change runs it again", async ({
  expect,
  writeProject,
  dev,
}) => {
  const config = (name: string) =>
    withSite(
      `import { defineDocs } from "vuesho/content";\nconst docs = defineDocs({ docs: { markdown: () => ({ markdownItPlugins: [${marker(name)}] }) } });\n`,
    );
  const root = await writeProject({
    "config/site.ts": config("first"),
    "content/index.md": page("title: Home"),
  });
  await symlink(path.join(root, "config/site.ts"), path.join(root, "vuesho.config.ts"));
  const site = await dev(root);
  expect(await site.page("content/index.md")).toContain('"marker first"');
  await writeFile(path.join(root, "config/site.ts"), config("second"));
  await site.changed("config/site.ts");
  expect(await site.page("content/index.md")).toContain('"marker second"');
});

it("a collection has the files `import.meta.glob` imports, in development and in a build", async ({
  expect,
  writeProject,
  dev,
}) => {
  const files = [
    "a.md",
    "sub/b.md",
    "[slug].md",
    "a b.md",
    "Upper.MD",
    "_part.md",
    "_parts/c.md",
    ".dot.md",
    ".dir/d.md",
    "node_modules/pkg/readme.md",
    "sub/node_modules/e.md",
    "x.md",
    "xx.md",
    "notes/draft.md",
  ];
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineCollections, defineDocs } from "vuesho/content";
const docs = defineDocs({ docs: { files: ["**/*.md", "!notes/**", ".dir/*.md", "[ab].md", "**/*.MD"] } });
const notes = defineCollections({ type: "doc", dir: "content/notes" });
`),
    ...Object.fromEntries(files.map((file) => [`content/${file}`, page("title: Page")])),
  });
  const listed = (await buildOf(root)).pages.filter((file) => !file.startsWith("content/notes/"));
  expect(listed).toEqual(
    ["Upper.MD", "[slug].md", "a b.md", "a.md", "sub/b.md", "x.md", "xx.md"].map(
      (file) => `content/${file}`,
    ),
  );

  // Vite evaluates the imports of the server module in development and bundles them in a build, and both must list
  // the same files.
  const code = await (await dev(root)).collections();
  const call = /load: import\.meta\.glob\((\[.*?\]), (\{.*?\})\)/.exec(code)!;
  const options = { ...JSON.parse(call[2]!), query: "?raw" };
  await writeFile(
    path.join(root, "entry.js"),
    `export default Object.keys(import.meta.glob(${call[1]}, ${JSON.stringify(options)}));\n`,
  );
  const inline = { root, configFile: false as const, logLevel: "error" as const };
  const server = await createServer({ ...inline, server: { middlewareMode: true, ws: false } });
  const served: string[] = (await server.ssrLoadModule("/entry.js")).default;
  await server.close();
  const output = await build({ ...inline, build: { write: false, ssr: "entry.js" } });
  const chunk = ([output].flat()[0] as { output: { code: string }[] }).output[0]!.code;
  const bundled: string[] = (await import(`data:text/javascript,${encodeURIComponent(chunk)}`))
    .default;
  const keys = (list: string[]) => list.map((key) => `content/${key.slice(2)}`).sort();
  expect(keys(served)).toEqual(listed);
  expect(keys(bundled)).toEqual(listed);
});

it("a pattern that `import.meta.glob` reads differently in development and in a build fails", async ({
  expect,
  writeProject,
}) => {
  for (const pattern of ["+(a|b).md", "(group)/*.md", String.raw`\[slug\].md`]) {
    const root = await writeProject({
      "vuesho.config.ts": withSite(
        `import { defineDocs } from "vuesho/content";\nconst docs = defineDocs({ meta: { files: ${JSON.stringify([pattern])} } });\n`,
      ),
      "content/index.md": page("title: Home"),
    });
    await expect(buildOf(root)).rejects.toThrow(
      `[Vuesho] the pattern "${pattern}" of \`meta.files\` of the collection "content" in vuesho.config.ts has "(", ")" or "\\", which \`import.meta.glob\` reads differently in development and in a build:`,
    );
  }
});

describe.concurrent("pages and meta files of dynamic folders, and data from code", () => {
  // The tests share a project of the default collection, each with its files in a folder of its own, and its server.
  let root: string;
  let site: Awaited<ReturnType<typeof dev>>;
  const frontmatterScript = (value: string) =>
    `<script>\nimport { frameworks } from "../../../src/frameworks";\nexport const frontmatter = ${value};\n</script>`;
  beforeAll(async () => {
    const { cleanup, undo } = groupCleanup();
    root = await writeProject(
      {
        "vuesho.config.ts": withSite(
          `import { defineDocs } from "vuesho/content";\n\nconst docs = defineDocs();\n`,
        ),
        "src/frameworks.ts": `export const frameworks = { waku: "Waku", astro: "Astro" };\n`,

        "content/props/[framework]/meta.json": '{ "staticParams": [{ "framework": "waku" }] }',
        "content/props/[framework]/deploy.md": page("title: Deploy", "{{ framework }}"),
        "content/props/[framework]/_part.md": "Text.",
        "content/props/[framework]/own.md": page(
          "title: Own",
          "<script setup>\ndefineProps({ version: String });\n</script>",
        ),

        "content/unlisted/[framework]/meta.json": '{ "staticParams": [{ "framework": "waku" }] }',
        "content/unlisted/[framework]/[version]/deploy.md": page(
          "title: Deploy",
          "<script>\nexport const frontmatter = ({ version }) => ({ title: version });\n</script>",
        ),

        "content/meta-code/[framework]/meta.ts": `import { frameworks } from "../../../src/frameworks";

export const staticParams = Object.keys(frameworks).map((framework) => ({ framework }));

export default ({ framework }: { framework: keyof typeof frameworks }) => ({
  title: frameworks[framework],
  icon: framework,
  pages: ["index"],
});
`,
        "content/meta-code/[framework]/index.md": page("title: Home"),
        "content/meta-code/guide/meta.js": `export default { title: "Guide", pages: ["install"] };\n`,
        "content/meta-code/guide/install.md": page("title: Install"),
        "content/meta-bad/[framework]/meta.ts": `export const staticParams = [{ framework: "waku" }];\nexport default () => ({ icon: 1 });\n`,

        "content/script/[framework]/meta.json":
          '{ "staticParams": [{ "framework": "waku" }, { "framework": "astro" }] }',
        "content/script/[framework]/index.md": page(
          "title: Quick Start",
          frontmatterScript(
            "({ framework }) => ({ description: `Start on ${frameworks[framework]}.` })",
          ),
        ),
        "content/script/guide/about.md": page(
          "title: About",
          frontmatterScript("{ description: Object.values(frameworks).join(', ') }"),
        ),
        "content/script/guide/two.md": page(
          "title: Two",
          "<script>\nexport const frontmatter = {}, other = 1;\n</script>",
        ),
        "content/script/guide/listed.md": page(
          "title: Listed",
          '<script>\nconst frontmatter = { title: "Other" };\nexport { frontmatter };\n</script>',
        ),
      },
      cleanup,
    );
    site = await dev(root, cleanup);
    return undo;
  });

  test("a page of a dynamic file receives the params of its path in its collection as props", async ({
    expect,
  }) => {
    expect(await site.page("content/props/[framework]/deploy.md")).toContain("framework: String");
    expect(await site.page("content/props/[framework]/_part.md")).not.toContain(
      "framework: String",
    );
    await expect(site.page("content/props/[framework]/own.md")).rejects.toThrow(
      "/content/props/[framework]/own.md: the page receives its params as props (`framework`), and its `defineProps()` doesn't declare them: add them to its props, like `defineProps({ framework: String })`, or remove its `defineProps()`. (E-PAGE-PROPS)",
    );
  });

  test("the frontmatter in code of a dynamic file with a param no list names fails, naming the file and the fix", async ({
    expect,
  }) => {
    await expect(site.data("content/unlisted/[framework]/[version]/deploy.md")).rejects.toThrow(
      /^\[Vuesho\] content\/unlisted\/\[framework\]\/\[version\]\/deploy\.md: No value of "\[version\]" is listed.*List the values of its params with `staticParams`/,
    );
  });

  test("a meta file in code gives its data, or a function of the params of its folder, run by the build for each", async ({
    expect,
  }) => {
    expect(await site.data("content/meta-code/[framework]/meta.ts")).toBe(
      'export default { "staticParams": [{ "framework": "waku" }, { "framework": "astro" }], "~at": { "{\\"framework\\":\\"waku\\"}": { "title": "Waku", "pages": ["index"], "icon": "waku" }, "{\\"framework\\":\\"astro\\"}": { "title": "Astro", "pages": ["index"], "icon": "astro" } } };\n',
    );
    expect(await site.data("content/meta-code/guide/meta.js")).toBe(
      'export default { "title": "Guide", "pages": ["install"] };\n',
    );
    expect(await site.dependencies("content/meta-code/[framework]/meta.ts?vuesho-data")).toContain(
      "src/frameworks.ts",
    );
    await expect(site.data("content/meta-bad/[framework]/meta.ts")).rejects.toThrow(
      '[Vuesho] content/meta-bad/[framework]/meta.ts doesn\'t match the schema of its collection for {"framework":"waku"}:\n  - icon:',
    );
  });

  test("`export const frontmatter` of a page's `<script>` is merged over its YAML, for each params of a dynamic file", async ({
    expect,
  }) => {
    expect(await site.data("content/script/[framework]/index.md")).toBe(
      'export default { "title": "Quick Start", "~at": { "{\\"framework\\":\\"waku\\"}": { "title": "Quick Start", "description": "Start on Waku." }, "{\\"framework\\":\\"astro\\"}": { "title": "Quick Start", "description": "Start on Astro." } } };\n',
    );
    expect(await site.data("content/script/guide/about.md")).toBe(
      'export default { "title": "About", "description": "Waku, Astro" };\n',
    );
    // The values of the params come from the meta files of the page's folders, so a change of one compiles the page
    // again.
    expect(await site.dependencies("content/script/[framework]/index.md?vuesho-data")).toContain(
      "content/script/[framework]/meta.json",
    );

    // The component leaves out the frontmatter and the imports only it uses, so that code never reaches the browser.
    const component = await site.page("content/script/[framework]/index.md");
    expect(component).not.toContain("frameworks");
    expect(component).not.toContain("frontmatter");

    await expect(site.data("content/script/guide/two.md")).rejects.toThrow(
      "content/script/guide/two.md:6:1: Declare `frontmatter` in a statement of its own",
    );
    await expect(site.data("content/script/guide/listed.md")).rejects.toThrow(
      "content/script/guide/listed.md:7:1: Declare `frontmatter` in a statement of its own",
    );
  });
});

test("an icon from code is an import of the file, which the data module imports in its place", async () => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(
      `import { defineDocs } from "vuesho/content";\n\nconst docs = defineDocs();\n`,
    ),
    "node_modules/icon-lib/package.json":
      '{ "name": "icon-lib", "type": "module", "main": "index.js" }',
    "node_modules/icon-lib/index.js": `export const Rocket = { name: "Rocket", render: () => null };
export const Boat = { name: "Boat", render: () => null };
export default { name: "Logo", render: () => null };
`,
    "src/icons.ts": `export { Rocket as waku, Boat as astro } from "icon-lib";\n`,
    "content/[framework]/meta.ts": `import * as icons from "../../src/icons";

export const staticParams = [{ framework: "waku" }, { framework: "astro" }];

export default ({ framework }: { framework: "waku" | "astro" }) => ({ icon: icons[framework] });
`,
    "content/[framework]/index.md": page("title: Home"),
    "content/guide/meta.ts": `import { Rocket } from "icon-lib";\n\nexport default { title: "Guide", icon: Rocket };\n`,
    "content/guide/index.md": page(
      "title: Guide",
      '<script>\nimport Logo from "icon-lib";\nexport const frontmatter = { icon: Logo };\n</script>',
    ),
  });
  const site = await dev(root);

  expect(await site.data("content/[framework]/meta.ts")).toBe(
    [
      'import { waku as _i0 } from "../../src/icons";',
      'import { astro as _i1 } from "../../src/icons";',
      'export default { "staticParams": [{ "framework": "waku" }, { "framework": "astro" }], "~at": { "{\\"framework\\":\\"waku\\"}": { "icon": _i0 }, "{\\"framework\\":\\"astro\\"}": { "icon": _i1 } } };',
      "",
    ].join("\n"),
  );
  expect(await site.data("content/guide/meta.ts")).toBe(
    'import { Rocket as _i0 } from "icon-lib";\nexport default { "title": "Guide", "icon": _i0 };\n',
  );
  expect(await site.data("content/guide/index.md")).toBe(
    'import _i0 from "icon-lib";\nexport default { "title": "Guide", "icon": _i0 };\n',
  );

  const build = await buildOf(root);
  await build.collections();
  expect(build.compiled("ssr", "content/guide/index.md?vuesho-data")).toBe(
    'import _i0 from "icon-lib";\nexport default { "title": "Guide", "icon": _i0 };\n',
  );

  await mkdir(path.join(root, "content/local"));
  await writeFile(
    path.join(root, "content/local/meta.ts"),
    `const Local = { name: "Local", render: () => null };\nexport default { icon: Local };\n`,
  );
  await expect(site.data("content/local/meta.ts")).rejects.toThrow(
    "[Vuesho] content/local/meta.ts: `icon` is a value of code that is not JSON, a `Date` or an import of the file: import it in the file, or give data.",
  );
});

test("a build compiles the Markdown of a page once, for the environment that compiles it first and the other", async () => {
  // The build evaluates the config in this process, so the parser counts in a global.
  const counted = globalThis as { parsed?: number };
  onTestFinished(() => void delete counted.parsed);
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();
const counter = (md) => md.core.ruler.push("count", () => void globalThis.parsed++);
export default createSite(docs.toSource()).config({ markdown: { markdownItPlugins: [counter] } });
`,
    "content/index.md": page("title: Home"),
  });
  for (const order of [
    ["client", "ssr"],
    ["ssr", "client"],
  ] as const) {
    counted.parsed = 0;
    const build = await buildOf(root);
    const [first, second] = order.map((name) => build.builder.environments[name]!);
    await build.builder.build(first!);
    await build.builder.build(second!);
    expect(counted.parsed).toBe(1);
    expect(/[?&]vuesho-outputs\b/.test(build.compiled(order[1], "content/index.md")!)).toBe(
      order[1] === "ssr",
    );
    // The other environment takes the cached result once, and an environment never takes a result it cached itself,
    // so both builds parse again.
    await build.builder.build(first!);
    await build.builder.build(first!);
    expect(counted.parsed).toBe(3);
  }
});

test("writes the JSON Schema of each collection for editors, from Standard JSON Schema", async () => {
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineCollections, defineDocs } from "vuesho/content";
import { z } from "zod";

const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "blog", schema: z.object({ title: z.string(), tags: z.array(z.string()) }) });
// a function of the file, and a schema without a converter, have no JSON Schema
const notes = defineCollections({ type: "doc", dir: "notes", schema: () => z.object({ title: z.string() }) });
const plain = defineCollections({ type: "doc", dir: "plain", schema: ${schemaCode("return { value };")} });
const authors = defineCollections({ type: "meta", dir: "authors", schema: z.object({ name: z.string() }) });
`),
    "content/index.md": page("title: Home"),
    "authors/fuma.json": '{ "name": "Fuma" }',
    "blog/hello.md": page("title: Hello\ntags: [a]"),
    "notes/a.md": page("title: A"),
    "plain/a.md": page("title: A"),
  });
  await symlink(
    path.resolve(import.meta.dirname, "../../node_modules/zod"),
    path.join(root, "node_modules/zod"),
  );
  const dir = path.join(root, "node_modules/.vuesho/json-schema");
  const read = async (name: string) => JSON.parse(await readFile(path.join(dir, name), "utf8"));

  await (await buildOf(root)).collections();
  // A schema is named after the folder of its collection.
  expect((await readdir(dir)).sort()).toEqual([
    "authors.json",
    "blog.json",
    "content.docs.json",
    "content.meta.json",
  ]);
  // A data file takes no frontmatter fields of the plugins.
  expect((await read("authors.json")).required).toEqual(["name"]);
  expect(await read("blog.json")).toEqual({
    $schema: "http://json-schema.org/draft-07/schema#",
    type: "object",
    properties: { title: { type: "string" }, tags: { type: "array", items: { type: "string" } } },
    required: ["title", "tags"],
  });
  expect(await read("content.docs.json")).toMatchObject({ required: ["title"] });
  expect(Object.keys((await read("content.meta.json")).properties)).toContain("pages");
});

test("the build writes the components of every page for the type check: the collections' folders, then the site's, then the plugins, then the built-ins", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections, defineDocs } from "vuesho/content";

const docs = defineDocs();
const blog = defineCollections({ type: "doc", dir: "blog", files: ["posts/**/*.md"], components: "src/components/blog" });

export default createSite({ docs: docs.toSource(), blog: blog.toSource({ baseDir: "blog" }) }).plugins(
  { name: "acme", components: { Callout: "/src/acme.ts", Badge: "/src/acme.ts", Note: "/src/acme.ts" } },
  { name: "later", components: { Badge: "/src/later.ts" } },
);
`,
    "content/index.md": page("title: Home"),
    "blog/posts/hello.md": page("title: Hello"),
    "src/acme.ts":
      "export const Callout = {};\nexport const Badge = {};\nexport const Note = {};\n",
    "src/later.ts": "export const Badge = {};\n",
    "src/components/content/Note.vue": "<template><i /></template>\n",
    "src/components/blog/Note.vue": "<template><b /></template>\n",
    "src/components/blog/blockquote.vue": "<template><q /></template>\n",
    // Not a component: a component's helper, or its stylesheet.
    "src/components/blog/parts/Inner.vue": "<template><i /></template>\n",
    "src/components/blog/note.css": "i { color: red }\n",
  });

  await (await buildOf(root)).collections();
  const written = JSON.parse(
    await readFile(path.join(root, "node_modules/.vuesho/page-components.json"), "utf8"),
  );
  const real = realpathSync(root);
  const file = (name: string) => ({ from: path.join(real, name), export: "default" });
  expect(written).toMatchObject({
    Callout: { from: path.join(real, "src/acme.ts"), export: "Callout" },
    Badge: { from: path.join(real, "src/later.ts"), export: "Badge" },
    Note: file("src/components/blog/Note.vue"),
    blockquote: file("src/components/blog/blockquote.vue"),
    Cards: { from: "vuesho/components", export: "Cards" },
  });
  expect(written).not.toHaveProperty("Inner");
});

test("in a build, a converter that throws warns once for its collection, and a write that fails warns", async () => {
  const throwing = `{ "~standard": { version: 1, vendor: "test", validate: (value) => ({ value }), jsonSchema: { input() { throw new Error("no JSON Schema of this"); }, output() { return {}; } } } }`;
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineDocs } from "vuesho/content";
const schema = ${throwing};
const docs = defineDocs({ dir: "blog", docs: { schema }, meta: { schema } });
`),
    "blog/hello.md": page("title: Hello"),
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  await (await buildOf(root)).collections();
  expect(warn.mock.calls).toEqual([
    [
      '[Vuesho] The collection "blog" has no JSON Schema for editors, since its schema fails to convert: no JSON Schema of this',
    ],
  ]);

  // The folder holds a file and can't be written, so its files can't be replaced.
  warn.mockClear();
  const dir = path.join(root, "node_modules/.vuesho/json-schema");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "old.json"), "");
  await chmod(dir, 0o555);
  onTestFinished(() => chmod(dir, 0o755));
  await writeFile(
    path.join(root, "vuesho.config.ts"),
    `import { createSite } from "vuesho/config";\nimport { defineCollections } from "vuesho/content";\nconst blog = defineCollections({ type: "doc", dir: "blog" });\nexport default createSite(blog.toSource());\n`,
  );
  await (await buildOf(root)).collections();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]![0]).toMatch(
    /^\[Vuesho\] The JSON Schemas of the collections for editors fail to write to "node_modules\/\.vuesho\/json-schema": /,
  );
});

test("`lastModified` warns once for its collection when git fails, as outside a repository", async () => {
  clearGitEnv();
  const root = await writeProject({
    "vuesho.config.ts": withSite(`import { defineDocs } from "vuesho/content";
const docs = defineDocs({ docs: { lastModified: true } });
`),
    "content/index.md": page("title: Home"),
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => {
    warn.mockRestore();
    vi.unstubAllEnvs();
  });
  const build = await buildOf(root);
  expect(await build.collections()).toContain("lastModified: {}");
  await build.collections();
  expect(warn).toHaveBeenCalledTimes(1);
  expect(warn.mock.calls[0]![0]).toMatch(
    /^\[Vuesho\] `lastModified` of the collection "content" reads no dates, since git fails in content: fatal: not a git repository/,
  );
});

test("in development, writes the JSON Schemas when the server starts and when the config changes", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections } from "vuesho/content";
const blog = defineCollections({ type: "doc", dir: "blog" });
export default createSite(blog.toSource());
`,
    "blog/hello.md": page("title: Hello"),
  });
  const dir = path.join(root, "node_modules/.vuesho/json-schema");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  onTestFinished(() => warn.mockRestore());
  const site = await dev(root);
  // The schemas are written when the server starts, before it answers.
  expect(await readdir(dir)).toEqual(["blog.json"]);

  await writeFile(
    path.join(root, "vuesho.config.ts"),
    withSite(`import { defineDocs } from "vuesho/content";
const schema = { "~standard": { version: 1, vendor: "test", validate: (value) => ({ value }), jsonSchema: { input() { throw new Error("no JSON Schema of this"); }, output() { return {}; } } } };
const docs = defineDocs({ dir: "blog", docs: { schema } });
`),
  );
  await site.changed("vuesho.config.ts");
  expect(await readdir(dir)).toEqual(["blog.meta.json"]);
  expect(warn.mock.calls).toEqual([
    [
      '[Vuesho] The collection "blog" has no JSON Schema for editors, since its schema fails to convert: no JSON Schema of this',
    ],
  ]);
});
