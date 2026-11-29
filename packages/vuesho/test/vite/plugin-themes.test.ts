import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { defineComponent, h } from "vue";
import { expect, onTestFinished, test } from "vitest";
import { useWrappingSlot } from "../../src/app/theme";
import {
  getSlotComponents,
  resolveReplacingSlot,
  resolveTheme,
  type PluginThemeEntry,
  type Theme,
} from "../../src/app/theme";
import { createSite, type Site } from "../../src/site/site";
import { baseTheme } from "../../src/theme";
import { evaluateConfig } from "../../src/vite/config";
import { useSearchContext } from "../../src/ui/contexts/search";
import { serve } from "@vuesho/testing/serve";
import { writeProject } from "@vuesho/testing/project";
import { withNodeStackTraces } from "../stack-traces";
import { writeFiles } from "@vuesho/testing/files";

async function themesOf(root: string) {
  const config = path.join(root, "vuesho.config.ts");
  const content = evaluateConfig({
    root,
    config: existsSync(config) ? config : undefined,
    isDev: false,
  });
  return (await content.getBuildPlugins()).themes;
}

test("the build reads the themes of the plugins of the default export, whatever expression gives it", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { flexsearchPlugin } from "vuesho/search/flexsearch";
import { feedbackPlugin } from "./src/server/feedback";

const docs = defineDocs();
const extra = [{ name: "site:none" }, false, [{ name: "site:nested", theme: "acme/nested" }]];

const app = createSite(docs.toSource()).plugins(
  feedbackPlugin(),
  ...extra,
  recommendedPreset({ search: false }),
  flexsearchPlugin(),
);

export default app.config({}).plugins === undefined ? app.config({ site: { name: "Docs" } }) : app;
`,
    "src/server/feedback.ts": `export const feedbackPlugin = () => ({ name: "site:feedback", theme: "/src/feedback/theme.ts" });\n`,
  });
  expect(await themesOf(root)).toEqual([
    { plugin: "site:feedback", module: "/src/feedback/theme.ts" },
    { plugin: "site:nested", module: "acme/nested" },
    { plugin: "flexsearch", module: "vuesho/theme/search/flexsearch" },
  ]);
});

// The default config of a site with only its pages lists the recommended preset, whose search brings its dialog,
// which `vite-config.test.ts` reads in the theme module.
test("a config has the themes of the plugins it lists only, and the recommended preset without search none", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";\nexport default createSite({ files: [] }).config({});\n`,
  });
  expect(await themesOf(root)).toEqual([]);
  await writeFile(
    path.join(root, "vuesho.config.ts"),
    `import { createSite, recommendedPreset } from "vuesho/config";
const preset = recommendedPreset({ search: false });
export { site as default };
const site = createSite({ files: [] }).plugins(...preset);
`,
  );
  expect(await themesOf(root)).toEqual([]);
});

test("a plugin created with a top-level `await`", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
const make = async (name, theme) => ({ name, theme });
export default createSite({ files: [] })
  .plugins(await make("site:a", "acme/a"), [await make("site:b", "acme/b")])
  .config({ ...(await Promise.resolve({})) });
`,
  });
  expect(await themesOf(root)).toEqual([
    { plugin: "site:a", module: "acme/a" },
    { plugin: "site:b", module: "acme/b" },
  ]);
});

test("a plugin the build can't create fails, naming where it is written and the fix", async () => {
  const config = (code: string) =>
    writeProject({
      "vuesho.config.ts": `import { createSite } from "vuesho/config";\nimport { defineDocs } from "vuesho/content";\nconst docs = defineDocs();\n${code}`,
    });
  const broken = await config(
    `const broken = () => { throw new Error("no key"); };\nexport default createSite(docs.toSource()).plugins(broken());\n`,
  );
  await withNodeStackTraces(() =>
    expect(themesOf(broken)).rejects.toThrow(
      "[Vuesho] vuesho.config.ts:5:52: running it for the build failed: no key",
    ),
  );
  // A plugin can't read the pages of a collection or use the runtime of Nitro when it is created, but its hooks can.
  const pages = await config(
    `const openapi = (source) => ({ name: "openapi", theme: String(source.files().length) });\nexport default createSite(docs.toSource()).plugins(openapi(docs.toSource()));\n`,
  );
  await withNodeStackTraces(() =>
    expect(themesOf(pages)).rejects.toThrow(
      '[Vuesho] vuesho.config.ts:5:52: the collection "content" holds pages, which the build reads only after the config runs, since their frontmatter fields come from the plugins: read its pages in a hook of a plugin, like `this.getPages()`',
    ),
  );
  await expect(
    themesOf(
      await config(
        `import { useStorage } from "nitro/storage";\nconst cache = (storage) => ({ name: "cache", theme: storage.theme });\nexport default createSite(docs.toSource()).plugins(cache(useStorage()));\n`,
      ),
    ),
  ).rejects.toThrow(
    'The config imports "nitro/storage", of Nitro\'s runtime, which only the server that Nitro builds has, so the build gets `undefined` from it: import it in the hook that uses it, like `await import("nitro/storage")`',
  );
  expect(
    await themesOf(
      await config(
        `import { useStorage } from "nitro/storage";\nexport default createSite(docs.toSource()).plugins({ name: "hooks", theme: "acme/theme", getPageBody: (page) => docs.toSource() && useStorage() && undefined });\n`,
      ),
    ),
  ).toEqual([{ plugin: "hooks", module: "acme/theme" }]);
  // A relative module has no file to be relative to.
  await expect(
    themesOf(
      await config(
        `export default createSite(docs.toSource()).plugins({ name: "x", theme: "./theme" });\n`,
      ),
    ),
  ).rejects.toThrow(
    '`theme` of the plugin "x" is "./theme": give a package export, like "acme/theme", or a path from the root of the project that starts with "/".',
  );
});

test("the build runs `.config()` as written, and reads its `markdown`", async () => {
  const siteMarkdown = async (options: string) => {
    const root = await writeProject({
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
const fails = () => {
  throw new Error("the build ran it");
};
const shared = { markdown: { imageSize: false } };
const options = ${options};
export default createSite({ files: [] }).config(options);
`,
    });
    const content = evaluateConfig({
      root,
      config: path.join(root, "vuesho.config.ts"),
      isDev: false,
    });
    return (await content.getBuildPlugins()).getSiteMarkdown();
  };
  expect(await siteMarkdown(`{ site: { name: "Acme" }, markdown: { imageSize: false } }`)).toEqual({
    imageSize: false,
  });
  expect(await siteMarkdown(`{ site: { name: "Acme" } }`)).toBeUndefined();
  expect(await siteMarkdown(`{ ...shared, site: { name: "Acme" } }`)).toEqual({ imageSize: false });
  await withNodeStackTraces(() =>
    expect(siteMarkdown(`{ site: { name: fails() } }`)).rejects.toThrow(
      "[Vuesho] vuesho.config.ts:6:33: running it for the build failed: the build ran it",
    ),
  );
});

test("a config imports a component, like the title of the navigation, which the build gives as a stand-in", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import Logo from "./src/Logo.vue";
export default createSite({ files: [] })
  .plugins({ name: "acme", theme: \`acme/\${Logo.name}\` })
  .config({ ui: { nav: { title: Logo } } });
`,
    "src/Logo.vue": "<template><b>Acme</b></template>\n",
  });
  expect(await themesOf(root)).toEqual([{ plugin: "acme", module: "acme/Logo" }]);
});

test("the build reads the options of Nitro that the plugins give", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { ogImagePlugin } from "vuesho/og";
export default createSite({ files: [] }).plugins(ogImagePlugin(), { name: "acme", nitro: { traceDeps: ["sharp*"] } });
`,
  });
  const content = evaluateConfig({
    root,
    config: path.join(root, "vuesho.config.ts"),
    isDev: false,
  });
  expect((await content.getBuildPlugins()).nitro).toEqual([
    {
      plugin: "og-image",
      options: { traceDeps: ["takumi-js*", "@takumi-rs/core*", "@takumi-rs/wasm*"] },
    },
    { plugin: "acme", options: { traceDeps: ["sharp*"] } },
  ]);
});

test("the collections and the themes of the plugins read one evaluation of the config, until a file it ran changes", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { same } from "./same";

const docs = defineDocs({ dir: same("content") });
export default createSite(docs.toSource())
  .plugins({ name: "acme", theme: same("acme/theme") });
`,
    // This module logs each run, so the test can count the evaluations.
    "same.ts": `import { appendFileSync } from "node:fs";\nappendFileSync(new URL("./runs.log", import.meta.url), "run\\n");\nexport const same = (value) => value;\n`,
    "content/index.md": "# Home\n",
  });
  const runs = async () =>
    (await readFile(path.join(root, "runs.log"), "utf8")).split("\n").length - 1;
  const content = evaluateConfig({
    root,
    config: path.join(root, "vuesho.config.ts"),
    isDev: true,
  });
  const [read] = await Promise.all([
    content.getBuildPlugins(),
    content.getBuildPlugins(),
    content.getPageOptions(path.join(root, "content/index.md")),
  ]);
  expect(read.themes).toEqual([{ plugin: "acme", module: "acme/theme" }]);
  expect(read.built).toEqual([{ plugin: "acme", module: "acme/theme" }]);
  expect((await content.listInputs()).sort()).toEqual(
    [path.join(root, "same.ts"), path.join(root, "vuesho.config.ts")].sort(),
  );
  expect(await runs()).toBe(1);
  content.invalidate(path.join(root, "content/index.md"));
  await content.getBuildPlugins();
  expect(await runs()).toBe(1);
  content.invalidate(path.join(root, "same.ts"));
  await Promise.all([content.getBuildPlugins(), content.listInputs()]);
  expect(await runs()).toBe(2);
});

test("a config whose default export is not a site fails, and one that fails to run names the config", async () => {
  const read = (code: string) =>
    writeProject({ "vuesho.config.ts": code }).then((root) =>
      evaluateConfig({
        root,
        config: path.join(root, "vuesho.config.ts"),
        isDev: false,
      }).getBuildPlugins(),
    );
  await expect(
    read('import { defineDocs } from "vuesho/content";\nexport default defineDocs();\n'),
  ).rejects.toThrow(
    "[Vuesho] vuesho.config.ts: the default export is not a site: export the site that `createSite()` creates, with its `.plugins()` and `.config()`.",
  );
  await expect(
    read(
      'import { defineDocs } from "vuesho/content";\nimport { dir } from "./missing";\nconst docs = defineDocs({ dir });\n',
    ),
  ).rejects.toThrow("[Vuesho] vuesho.config.ts: running it for the build failed:");
});

test("the build compiles a package built on Vuesho that the config imports, linked or installed", async () => {
  const files = {
    "package.json":
      '{ "name": "acme", "type": "module", "exports": "./index.js", "peerDependencies": { "vuesho": "*" } }',
    // Vite's compile defines `import.meta.env` and Node's import of the file doesn't, so the theme tells which one ran.
    "index.js":
      'export const acme = () => ({ name: "acme", theme: typeof import.meta.env === "object" ? "acme/compiled" : "acme/as-is" });\n',
  };
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { acme } from "acme";
export default createSite({ files: [] }).plugins(acme());
`,
    ...Object.fromEntries(
      Object.entries(files).map(([name, content]) => [`node_modules/acme/${name}`, content]),
    ),
  });
  const read = (noExternal: string[]) =>
    evaluateConfig({ root, config: path.join(root, "vuesho.config.ts"), isDev: false, noExternal })
      .getBuildPlugins()
      .then(({ themes }) => themes.map(({ module }) => module));
  expect(await read(["acme"])).toEqual(["acme/compiled"]);
  expect(await read([])).toEqual(["acme/as-is"]);
  // A package of a workspace has its real folder outside the root, which reaches it through a link.
  const linked = await realpath(await mkdtemp(path.join(tmpdir(), "vuesho-acme-")));
  onTestFinished(() => rm(linked, { recursive: true }));
  writeFiles(linked, files);
  await rm(path.join(root, "node_modules/acme"), { recursive: true });
  await symlink(linked, path.join(root, "node_modules/acme"));
  expect(await read(["acme"])).toEqual(["acme/compiled"]);
});

test("a package built on Vuesho that the build leaves to Node loads `vuesho/content`, whose collections have no files there", async () => {
  const root = await writeProject({
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { acme } from "acme";
export default createSite({ files: [] }).plugins(acme());
`,
    "node_modules/acme/package.json":
      '{ "name": "acme", "type": "module", "exports": "./index.js", "peerDependencies": { "vuesho": "*" } }',
    "node_modules/acme/index.js": `import { defaultMetaSchema, defineDocs } from "vuesho/content";

export const acme = () => {
  let read = "read";
  try {
    void defineDocs({ dir: "notes" }).toSource().files;
  } catch {
    read = "unread";
  }
  return { name: "acme", theme: \`acme/\${typeof defaultMetaSchema["~standard"].validate}/\${read}\` };
};
`,
  });
  // The site doesn't list the package, so the build doesn't bundle it.
  expect(await themesOf(root)).toEqual([{ plugin: "acme", module: "acme/function/unread" }]);

  const node = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      'import { defineDocs } from "vuesho/content"; defineDocs().toSource().files;',
    ],
    { cwd: root, encoding: "utf8" },
  );
  expect(node.stderr).toContain(
    '[Vuesho] `defineDocs()` of the folder "content" has no files here: Vuesho reads the files of a collection for a site, so read them where `vuesho dev`, `vuesho build` or the built server runs `vuesho.config`.',
  );
});

test("the theme of the site builds on the themes of its plugins, and a plugin theme can't take it over", () => {
  const [A, B, C] = [{}, {}, {}].map((each) =>
    defineComponent(() => () => h("p", JSON.stringify(each))),
  );
  const entry = (plugin: string, theme: object) => ({ plugin, module: `${plugin}/theme`, theme });

  // These tests use any component as a view, so the casts skip the types of views.
  const [a, b, c] = [A, B, C] as [never, never, never];
  const resolved = resolveTheme({ extends: { views: { a, b: a } }, views: { b: c } }, [
    entry("releases", { views: { a: b, b } }),
  ]);
  expect(resolved.views).toEqual({ a: B, b: C });

  expect(() => resolveTheme({}, [entry("feedback", undefined as never)])).toThrow(
    '[Vuesho] The module "feedback/theme" of the plugin "feedback" doesn\'t default-export a theme',
  );
  expect(() => resolveTheme({}, [entry("feedback", { Root: A })])).toThrow(
    '[Vuesho] The theme "feedback/theme" of the plugin "feedback" sets `Root`: the theme of a plugin adds to the theme of the site, without `Root`, `NotFound`, `ServerError` or `extends`.',
  );
  // A later plugin's layout, view or body wins.
  const later = resolveTheme({}, [
    entry("blog", { layouts: { post: A! }, views: { feed: A! }, bodies: { rich: A! } }),
    entry("news", { layouts: { post: B! }, views: { feed: B! }, bodies: { rich: B! } }),
  ]);
  expect([later.layouts.post, later.views.feed, later.bodies.rich]).toEqual([B, B, B]);
  expect(
    resolveTheme({ extends: { bodies: { card: a, logo: a } }, bodies: { card: c } }, [
      entry("og", { bodies: { card: b, banner: b } }),
    ]).bodies,
  ).toEqual({ card: C, logo: A, banner: B });
  expect(
    resolveTheme({}, [
      entry("a", { bodies: { rich: A! } }),
      entry("b", { bodies: { rich: undefined } }),
    ]).bodies,
  ).toEqual({ rich: A });
});

test("the composable that renders a slot gives its kind: one that adds renders all, one that replaces the last", () => {
  const [A, B, C] = [{}, {}, {}].map((each) =>
    defineComponent(() => () => h("p", JSON.stringify(each))),
  );
  const entry = (plugin: string, theme: object) => ({ plugin, module: `${plugin}/theme`, theme });
  const twoPlugins = resolveTheme({}, [
    entry("flexsearch", { slots: { "search-dialog": A!, "page-bottom": A! } }),
    entry("zbsearch", { slots: { "search-dialog": B!, "page-bottom": B! } }),
  ]);
  expect(getSlotComponents(twoPlugins, "page-bottom")).toEqual([A, B]);
  // A later plugin wins.
  expect(resolveReplacingSlot(twoPlugins, "search-dialog")).toBe(B);
  // The theme of the site wins, while the themes of `extends` come before the plugins.
  const own = resolveTheme(
    { extends: { slots: { "search-dialog": C! } }, slots: { "search-dialog": C! } },
    [
      entry("flexsearch", { slots: { "search-dialog": A! } }),
      entry("zbsearch", { slots: { "search-dialog": B! } }),
    ],
  );
  expect(resolveReplacingSlot(own, "search-dialog")).toBe(C);
  const one = resolveTheme({ extends: { slots: { "search-dialog": C! } } }, [
    entry("zbsearch", { slots: { "search-dialog": B! } }),
  ]);
  expect(resolveReplacingSlot(one, "search-dialog")).toBe(B);
  expect(resolveReplacingSlot(one, "nav-title")).toBeUndefined();
});

/** Serves the home page of a site whose app has `theme` and the themes of `plugins`, and gives the HTML of its app. */
async function appHtml(
  theme: Theme,
  plugins: readonly PluginThemeEntry[] = [],
  site: Site = createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] }),
) {
  const response = await serve(site, { app: { theme, plugins } })("/");
  expect(response.status).toBe(200);
  return /<div id="app"[^>]*>(.*)<\/div><script/s.exec(await response.text())![1]!;
}

test("a slot that wraps a part nests the components of the themes, the theme of the site outermost", async () => {
  const wrapper = (name: string) =>
    defineComponent(
      (_, { slots }) =>
        () =>
          h("div", { id: name }, slots.default?.()),
    );
  // The layout wraps its content in the slot, as the layouts of Vuesho do.
  const Layout = defineComponent({
    props: { page: { type: Object, required: true } },
    setup() {
      const Wrap = useWrappingSlot("layout-top" as never);
      return () => h(Wrap, null, () => h("p", "content"));
    },
  });
  const theme: Theme = {
    layouts: { default: Layout },
    extends: { slots: { "layout-top": wrapper("extended") } },
    slots: { "layout-top": wrapper("own") },
  };
  const plugin = { slots: { "layout-top": wrapper("plugin") } };
  expect(await appHtml(theme, [{ plugin: "acme", module: "acme/theme", theme: plugin }])).toBe(
    '<div id="own"><div id="plugin"><div id="extended"><p>content</p></div></div></div>',
  );
  expect(await appHtml({ layouts: { default: Layout } })).toBe("<!--[--><p>content</p><!--]-->");
});

test("plugins that share the module of their theme have it once", () => {
  const B = defineComponent(() => () => h("p", "B"));
  const post = {};
  const enhanced: string[] = [];
  const theme = {
    layouts: { post },
    slots: { "layout-top": B! },
    enhanceApp: () => void enhanced.push("acme"),
  };
  const resolved = resolveTheme({}, [
    { plugin: "acme:blog", module: "acme/theme", theme },
    { plugin: "acme:authors", module: "acme/theme", theme },
  ]);
  expect(resolved.layouts).toEqual({ post });
  expect(getSlotComponents(resolved, "layout-top")).toEqual([B]);
  void resolved.enhanceApp?.({} as never);
  expect(enhanced).toEqual(["acme"]);
});

test("the root has search when its theme has a dialog, with the options of `rootProps`", async () => {
  const Probe = defineComponent({
    props: { page: { type: Object, required: true } },
    setup() {
      const { enabled, hotKey } = useSearchContext();
      return () => h("p", `${enabled}:${hotKey.value.map((key) => key.display).join("+")}`);
    },
  });
  const site = createSite({
    files: [{ type: "page", path: "index.md", data: { title: "Home" } }],
  }).plugins({
    name: "keys",
    rootProps: () => ({ search: { hotKey: [{ key: "/", display: "/" }] } }),
  });
  // The root renders fragments and the dialog around the page, which leave comments.
  const render = async (slots: Theme["slots"]) =>
    (await appHtml({ extends: baseTheme, layouts: { default: Probe }, slots }, [], site)).replace(
      /<!--[^>]*-->/g,
      "",
    );
  expect(await render({})).toBe("<p>false:</p>");
  const Dialog = defineComponent(() => () => null);
  expect(await render({ "search-dialog": Dialog })).toBe("<p>true:/</p>");
});

test("the build reads a data collection that the config reads at its top level, as the server does", async () => {
  const root = await writeProject(
    {
      "authors/fuma.yaml": "name: Fuma Nama\n",
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections } from "vuesho/content";
import { z } from "zod";

const authors = defineCollections({ type: "meta", dir: "authors", schema: z.object({ name: z.string() }) });
const authorsById = Object.fromEntries(
  authors.toSource().files.map((file) => [file.path.replace(/\\.yaml$/, ""), file.data]),
);

export default createSite({ files: [] }).plugins({
  name: "acme",
  theme: \`acme/\${authorsById.fuma?.name === "Fuma Nama" ? "read" : "empty"}\`,
});
`,
    },
    undefined,
    ["zod"],
  );
  expect((await themesOf(root)).map(({ module }) => module)).toEqual(["acme/read"]);
});

test("a data collection that the config reads at its top level fails on a data file in code or a schema that validates asynchronously, naming the fix", async () => {
  const config = (files: Record<string, string>, schema: string, read: string) =>
    writeProject({
      ...files,
      "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { defineCollections } from "vuesho/content";

const authors = defineCollections({ type: "meta", dir: "authors", schema: ${schema} });
const names = ${read};

export default createSite({ authors: authors.toSource() }).plugins({ name: "acme", theme: \`acme/\${names.length}\` });
`,
    });
  const sync = `{ "~standard": { version: 1, vendor: "test", validate: (value) => ({ value }) } }`;
  const inCode = {
    "authors/fuma.yaml": "name: Fuma Nama\n",
    "authors/team/meta.ts": 'export default { name: "Team" };\n',
  };
  // The server runs a data file in code, so a config that reads the collection only there builds.
  expect(await themesOf(await config(inCode, sync, "[]"))).toEqual([
    { plugin: "acme", module: "acme/0" },
  ]);

  const read = "authors.toSource().files.map((file) => file.data.name)";
  await withNodeStackTraces(async () => {
    await expect(themesOf(await config(inCode, sync, read))).rejects.toThrow(
      '[Vuesho] vuesho.config.ts:5:33: authors/team/meta.ts is a data file in code, which the build can\'t run while vuesho.config.ts runs: write its data as YAML or JSON, or read the collection "authors" in a hook of a plugin.',
    );
    const promised = `{ "~standard": { version: 1, vendor: "test", validate: async (value) => ({ value }) } }`;
    await expect(
      themesOf(await config({ "authors/fuma.yaml": "name: Fuma Nama\n" }, promised, read)),
    ).rejects.toThrow(
      '[Vuesho] vuesho.config.ts:5:33: the schema of the collection "authors" validates authors/fuma.yaml asynchronously, which the build can\'t while vuesho.config.ts runs: read the collection in a hook of a plugin, or give it a schema that validates synchronously.',
    );
  });
});
