import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { resolveConfig } from "vite";
import { expect, onTestFinished, test } from "vitest";
import vuesho from "../../src/vite";
import type { VueshoOptions } from "../../src/vite/state";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { writeFiles } from "@vuesho/testing/files";

/** The config that Vite resolves with the plugins of `vuesho()` for a project. */
const resolved = (root: string, options?: VueshoOptions, define?: Record<string, string>) =>
  resolveConfig(
    { root, configFile: false, logLevel: "silent", plugins: [vuesho(options)], define },
    "serve",
  );

function pluginOf(options: VueshoOptions, name: string): any {
  const plugins = (vuesho(options) as unknown[]).flat(Infinity) as { name: string }[];
  return plugins.find((plugin) => plugin.name === name);
}

test("the theme module is used as written, and the default theme without one", async () => {
  // A site without `vuesho.config` needs its `content` folder.
  const root = await writeProject({ "content/index.md": "---\ntitle: Home\n---\n" });
  const plugins = (vuesho() as unknown[]).flat(Infinity) as any[];
  const byName = (name: string) => plugins.find((plugin) => plugin.name === name);
  await byName("vuesho").config({ root }, { command: "build" });
  const plugin = byName("vuesho:theme");
  // The themes of plugins resolve from the root, so the context keeps the id as it is.
  const context = {
    environment: { name: "client", config: { consumer: "client" } },
    resolve: async (id: string) => ({ id }),
    addWatchFile() {},
  };
  const load = (): Promise<string> => plugin.load.handler.call(context, "\0virtual:vuesho/theme");
  const fallback = await load();
  expect(fallback).toContain('export { default } from "vuesho/theme/default"');
  // The errors of the server name the file of the theme, and tell a site without one to create it.
  expect(fallback).toContain('import theme0 from "vuesho/theme/search/minisearch";');
  expect(fallback).toContain(
    'export const plugins = [{ plugin: "minisearch", module: "vuesho/theme/search/minisearch", theme: theme0 }];',
  );

  await mkdir(path.join(root, "src"));
  await writeFile(path.join(root, "src/theme.ts"), "export default {};");
  const theme = await load();
  // A theme module gets nothing of the default theme, since a theme builds on it with `extends`.
  expect(theme).not.toContain("vuesho/theme/default");
  expect(theme).toContain(`export { default } from ${JSON.stringify(`${root}/src/theme.ts`)}`);
});

test("in development, Vite scans the theme of a plugin that is a file of the project for dependencies", async () => {
  const root = await writeProject({
    "src/feedback/theme.ts": "export default {};",
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
export default createSite({ files: [] })
  .plugins({ name: "feedback", theme: "/src/feedback/theme.ts" });
`,
  });
  expect((await resolved(root)).optimizeDeps.entries).toContain("src/feedback/theme.ts");
});

test("adding or removing the config, the theme or its stylesheet restarts the dev server", async () => {
  const root = await writeProject({ "content/index.md": "---\ntitle: Home\n---\n" });
  const plugin = pluginOf({}, "vuesho");
  await plugin.config({ root }, { command: "serve" });
  let restarts = 0;
  const client = {};
  const server = { environments: { client }, restart: async () => void restarts++ };
  const change = (type: string, name: string) =>
    plugin.hotUpdate.call({ environment: client }, { type, file: path.join(root, name), server });
  for (const name of ["vuesho.config.ts", "src/theme.ts", "src/theme.css"]) {
    expect(change("create", name)).toEqual([]);
    expect(change("delete", name)).toEqual([]);
  }
  expect(change("update", "src/theme.ts")).toBeUndefined();
  expect(change("create", "src/other.ts")).toBeUndefined();
  expect(restarts).toBe(6);
});

test("in development, Vite scans the theme module of the plugin as a file, even with a `[` in its path", async () => {
  const root = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n",
    "src/[site]/theme.ts": "export default {};",
  });
  const { optimizeDeps } = await resolved(root, { theme: "src/[site]/theme.ts" });
  expect(optimizeDeps.entries).toContain("src/\\[site\\]/theme.ts");
});

test("fails once on an optional peer dependency the site imports without having it", async () => {
  // The site has none of the optional peers, which the package itself has.
  const root = await realpath(await mkdtemp(path.join(tmpdir(), "vuesho-peers-")));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "content"));
  const plugins = (vuesho() as unknown[]).flat(Infinity) as any[];
  const plugin = plugins.find((each) => each.name === "vuesho:optional-peers");
  // The plugin learns the root of the project once the config resolves.
  await plugins.find((each) => each.name === "vuesho").config({ root }, { command: "serve" });
  const importer = `${root}/node_modules/vuesho/src/theme/og/OGImage.vue?vue&type=script`;
  // Vite resolves a missing optional peer dependency to something that isn't a file.
  const missing = {
    resolve: async (id: string) => ({ id: `\0missing:${id}` }),
    error(message: string): never {
      throw new Error(message);
    },
  };
  await expect(plugin.resolveId.handler.call(missing, "takumi-js", importer, {})).rejects.toThrow(
    '[Vuesho] node_modules/vuesho/src/theme/og/OGImage.vue imports "takumi-js", an optional peer dependency of vuesho that the site doesn\'t have: install takumi-js in the site.',
  );
  // The error comes once, since the other imports of the build would repeat it.
  await expect(plugin.resolveId.handler.call(missing, "takumi-js", importer, {})).resolves.toEqual({
    id: "\0missing:takumi-js",
  });
  await expect(
    plugin.resolveId.handler.call(missing, "@lucide/vue/x", importer, {}),
  ).rejects.toThrow(
    '[Vuesho] node_modules/vuesho/src/theme/og/OGImage.vue imports "@lucide/vue/x", an optional peer dependency of vuesho that the site doesn\'t have: install @lucide/vue in the site.',
  );

  await mkdir(path.join(root, "node_modules/flexsearch"), { recursive: true });
  await writeFile(path.join(root, "node_modules/flexsearch/package.json"), "{}");
  await expect(plugin.resolveId.handler.call(missing, "flexsearch", importer, {})).resolves.toEqual(
    { id: "\0missing:flexsearch" },
  );
  // The plugin's filter takes the optional peers only.
  expect(plugin.resolveId.filter.id.some((pattern: RegExp) => pattern.test("vue"))).toBe(false);
});

test("the packages built on Vuesho that the site's packages built on it depend on are compiled too", async () => {
  const manifest = (fields: object) => JSON.stringify(fields);
  // Package managers install the dependencies of a package next to it, in its own `node_modules`.
  const root = await writeProject({
    "content/index.md": "---\ntitle: Home\n---\n",
    "package.json": manifest({ dependencies: { "acme-md": "1.0.0" } }),
    "node_modules/acme-md/package.json": manifest({
      name: "acme-md",
      peerDependencies: { vuesho: "*" },
      dependencies: { "acme-content": "1.0.0", "acme-util": "1.0.0" },
    }),
    "node_modules/acme-md/node_modules/acme-content/package.json": manifest({
      name: "acme-content",
      peerDependencies: { vuesho: "*" },
    }),
    "node_modules/acme-md/node_modules/acme-util/package.json": manifest({ name: "acme-util" }),
  });
  const config = await resolved(root);
  // Nitro adds a pattern of its own.
  const named = [config.ssr.noExternal].flat().filter((entry) => typeof entry === "string");
  // Reka UI is bundled with them, so the generation doesn't load its modules.
  expect(named).toEqual(["vuesho", "acme-md", "acme-content", "reka-ui"]);
  expect(config.optimizeDeps.exclude).toEqual(["vuesho", "acme-md", "acme-content"]);
});

test("the options of the site's Vue plugin join those Vuesho sets", () => {
  const isCustomElement = (tag: string) => tag.startsWith("x-");
  const { options } = pluginOf(
    { vue: { template: { compilerOptions: { isCustomElement } } } },
    "vite:vue",
  ).api;
  expect(options.template.compilerOptions.isCustomElement).toBe(isCustomElement);
});

test("the feature flags of Vue are those of the site, else the defaults of the Vue plugin", async () => {
  const root = await writeProject({ "content/index.md": "---\ntitle: Home\n---\n" });
  const flags = async (define?: Record<string, string>) => {
    const config = await resolved(root, undefined, define);
    return {
      options: String(config.define?.__VUE_OPTIONS_API__),
      devtools: String(config.define?.__VUE_PROD_DEVTOOLS__),
      details: String(config.define?.__VUE_PROD_HYDRATION_MISMATCH_DETAILS__),
    };
  };
  expect(await flags()).toEqual({ options: "true", devtools: "false", details: "false" });
  expect(
    await flags({ __VUE_PROD_DEVTOOLS__: "true", __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: "true" }),
  ).toEqual({ options: "true", devtools: "true", details: "true" });
});

test("with `trailingSlash`, the server and the app end a URL without a file extension with a slash", async () => {
  const root = await writeProject({
    "content/index.md":
      '---\ntitle: Home\n---\n\n[Guide](./guide.md) <a href="./guide.md">Raw</a>\n',
    "content/guide.md": "---\ntitle: Guide\n---\n",
    // A layout of the site's own, so the page renders without the components of the UI's layouts.
    "src/theme.ts": `import { defineTheme } from "vuesho/theme";
import Page from "./Page.vue";

export default defineTheme({ layouts: { default: Page } });
`,
    "src/Page.vue": `<script setup>
import { Link, addBasePath } from "vuesho/client";
defineProps(["page"]);
</script>

<template>
  <main>
    <component :is="page.Content" />
    <Link href="/guide">Link</Link>
    <a :href="addBasePath('/guide')">Path</a>
    <a :href="addBasePath('/llms.txt')">File</a>
  </main>
</template>
`,
  });
  // The browser build and the server read one constant of the build.
  const config = await resolved(root, { trailingSlash: true });
  expect(config.define?.["import.meta.env.VUESHO_TRAILING_SLASH"]).toBe("true");

  const origin = await listenDev(await startDev(root, { trailingSlash: true }));
  const redirect = await fetch(`${origin}/guide`, { redirect: "manual" });
  expect(redirect.status).toBe(308);
  expect(redirect.headers.get("Location")).toBe("/guide/");
  const html = await (await fetch(`${origin}/`)).text();
  const hrefs = [...html.matchAll(/<a [^>]*?href="([^"]*)"/g)].map((match) => match[1]);
  expect(hrefs).toEqual(["/guide/", "/guide/", "/guide/", "/guide/", "/llms.txt"]);
});

test("the config can be `vuesho.config.mts`, `.js` or `.mjs`", async () => {
  for (const ext of ["mts", "js", "mjs"]) {
    const root = await writeProject({
      "src/x/theme.ts": "export default {};",
      [`vuesho.config.${ext}`]: `import { createSite } from "vuesho/config";
export default createSite({ files: [] }).plugins({ name: "x", theme: "/src/x/theme.ts" });
`,
    });
    expect((await resolved(root)).optimizeDeps.entries).toContain("src/x/theme.ts");
  }
});

test("a package linked from outside the site imports the site's `vuesho` and `vue`, not the copies in its own folder", async () => {
  // A package in development, linked into the site, has its own install of its peers, here copies that tell themselves
  // apart from those of the site.
  const linked = await realpath(await mkdtemp(path.join(tmpdir(), "vuesho-acme-")));
  onTestFinished(() => rm(linked, { recursive: true }));
  const copy = (name: string) => ({
    [`node_modules/${name}/package.json`]: JSON.stringify({
      name,
      type: "module",
      exports: { ".": "./index.js", "./client": "./index.js", "./config": "./index.js" },
    }),
    [`node_modules/${name}/index.js`]: "export const copy = true;\n",
  });
  const files = {
    "package.json": JSON.stringify({
      name: "acme",
      type: "module",
      exports: "./index.js",
      peerDependencies: { vuesho: "*", vue: "*" },
    }),
    "index.js": `import * as config from "vuesho/config";
import * as vue from "vue";

const imported = "copy" in config || "copy" in vue ? "copy" : "site";
export const acme = () => ({
  name: "acme",
  nitro: { routeRules: { "/api/acme": { headers: { "x-acme": imported } } } },
  routes({ createApi }) {
    createApi({ path: "/api/acme", GET: () => new Response(imported) });
  },
});
`,
    ...copy("vuesho"),
    ...copy("vue"),
  };
  writeFiles(linked, files);
  const root = await writeProject({
    "package.json": JSON.stringify({ dependencies: { acme: "link:../acme" } }),
    "content/index.md": "---\ntitle: Home\n---\n",
    "vuesho.config.ts": `import { createSite } from "vuesho/config";
import { acme } from "acme";

export default createSite({ files: [{ type: "page", path: "index.md", data: { title: "Home" } }] }).plugins(acme());
`,
  });
  await symlink(linked, path.join(root, "node_modules/acme"));
  const server = await startDev(root);
  // The browser loads the site's.
  for (const id of ["vue", "vuesho/client"]) {
    const resolved = await server.environments.client.pluginContainer.resolveId(
      id,
      path.join(linked, "index.js"),
    );
    expect(resolved?.id.startsWith(linked), id).toBe(false);
  }
  // The server and the run of the config, which gives the route rules of the plugins, import the site's.
  const response = await fetch(`${await listenDev(server)}/api/acme`);
  expect(await response.text()).toBe("site");
  expect(response.headers.get("x-acme")).toBe("site");
});
