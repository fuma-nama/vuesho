import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig, type UserConfig } from "tsdown";
import {
  BUILD_DEFAULTS,
  sourceExports,
  sourcesBuild,
  REACT_SHIM,
  uiModules,
} from "../../scripts/package.ts";

const ui = uiModules(import.meta.dirname, [
  "breadcrumb",
  "components/accordion",
  "components/banner",
  "components/callout",
  "components/card",
  "components/codeblock",
  "components/dialog/search",
  "components/dialog/search-default",
  "components/dynamic-codeblock",
  "components/dynamic-codeblock.core",
  "components/files",
  "components/github-info",
  "components/heading",
  "components/image-zoom",
  "components/sidebar/base",
  "components/sidebar/link-item",
  "components/sidebar/page-tree",
  "components/sidebar/tabs",
  "components/sidebar/tabs/dropdown",
  "components/steps",
  "components/tabs",
  "components/toc",
  "components/toc/block",
  "components/toc/clerk",
  "components/toc/default",
  "components/type-table",
  "components/ui/accordion",
  "components/ui/button",
  "components/ui/collapsible",
  "components/ui/popover",
  "components/ui/tabs",
  "contexts/search",
  "contexts/tree",
  "hast",
  "layouts/docs",
  "layouts/docs/client",
  "layouts/docs/page",
  "layouts/docs/page/slots/breadcrumb",
  "layouts/docs/page/slots/container",
  "layouts/docs/page/slots/footer",
  "layouts/docs/page/slots/toc",
  "layouts/docs/slots/container",
  "layouts/docs/slots/header",
  "layouts/docs/slots/sidebar",
  "layouts/glass",
  "layouts/glass/page",
  "layouts/glass/page/slots/breadcrumb",
  "layouts/glass/page/slots/footer",
  "layouts/glass/page/slots/toc",
  "layouts/glass/slots/header",
  "layouts/glass/slots/sidebar",
  "layouts/home",
  "layouts/home/navbar",
  "layouts/home/not-found",
  "layouts/home/slots/container",
  "layouts/home/slots/header",
  "layouts/notebook",
  "layouts/notebook/client",
  "layouts/notebook/page",
  "layouts/notebook/page/slots/breadcrumb",
  "layouts/notebook/page/slots/container",
  "layouts/notebook/page/slots/footer",
  "layouts/notebook/page/slots/toc",
  "layouts/notebook/slots/container",
  "layouts/notebook/slots/header",
  "layouts/notebook/slots/sidebar",
  "layouts/shared",
  "layouts/shared/client",
  "layouts/shared/slots/language-select",
  "layouts/shared/slots/search-trigger",
  "layouts/shared/slots/theme-switch",
  "layouts/spacious",
  "layouts/spacious/page",
  "layouts/spacious/page/slots/breadcrumb",
  "layouts/spacious/page/slots/footer",
  "layouts/spacious/page/slots/toc",
  "layouts/spacious/slots/actions",
  "layouts/spacious/slots/header",
  "layouts/spacious/slots/sidebar",
  "markdown",
  "primitives/drawer",
  "search",
  "toc",
  "translate",
  "utils/use-copy-button",
  "utils/use-footer-items",
]);

export const sources = {
  "./theme": "./src/theme/index.ts",
  "./theme/default": "./src/theme/default.ts",
  "./theme/search/minisearch": "./src/theme/search/minisearch.ts",
  "./theme/search/flexsearch": "./src/theme/search/flexsearch.ts",
  "./theme/search/zbsearch": "./src/theme/search/zbsearch.ts",
  "./theme/og": "./src/theme/og/index.ts",
  "./components": "./src/markdown/components.ts",
  "./layouts/docs": "./src/theme/layouts/Docs.ts",
  "./layouts/notebook": "./src/theme/layouts/Notebook.ts",
  "./layouts/glass": "./src/theme/layouts/Glass.ts",
  "./layouts/spacious": "./src/theme/layouts/Spacious.ts",
  "./layouts/home": "./src/theme/layouts/Home.vue",
  ...ui,
  "./css/*": "./src/css/*",
  "./style/*": "./src/style/*",
};

const shared: UserConfig = {
  ...BUILD_DEFAULTS,
  exports: {
    exclude: [
      "cli",
      "site-config",
      "generate",
      "entry-client",
      "site-app",
      "entry-server",
      "negotiation",
      "static-files",
      "typography",
      "collections-fallback",
      "internal/server",
      "search/minisearch/modules",
      "search/zbsearch/database",
    ],
    customExports: (generated) => ({ ...generated, ...sourceExports(sources) }),
  },
  // The bundled `fumadocs-core` imports `react` and `react-dom/server.edge`.
  alias: {
    react: REACT_SHIM,
    "react-dom/server.edge": path.resolve("src/shims/react-dom-server.ts"),
  },
};
const bundled = [/^fumadocs-core/, /^@fumadocs\/tailwind/];
// The site's copies carry the module augmentations of its packages, which bundled declarations wouldn't have.
const sharedTypes = ["hast", "@shikijs/types"];
const external = [
  ...sharedTypes,
  /^node:/,
  /^algoliasearch(\/|$)/,
  /^@orama\/core(\/|$)/,
  /^@vue\/content-mapper$/,
  /^virtual:vuesho\//,
  /^vuesho\//,
  /^#vuesho\//,
];

export const entries = {
  config: "src/site/index.ts",
  content: "src/content/index.ts",
  schema: "src/content/zod-schemas.ts",
  i18n: "src/i18n/index.ts",
  client: "src/app/index.ts",
  internal: "src/app/internal.ts",
  server: "src/server/index.ts",
  "page-tree": "src/content/page-tree.ts",
  highlight: "src/highlight/index.ts",
  "highlight/shiki": "src/highlight/shiki.ts",
  ts2js: "src/markdown/ts2js/index.ts",
  search: "src/search/index.ts",
  markdown: "src/markdown/index.ts",
  "markdown/gfm": "src/markdown/gfm.ts",
  "lucide-icons": "src/plugins/lucide-icons.ts",
  "status-badges": "src/plugins/status-badges.ts",
  "search/minisearch/index": "src/search/minisearch/index.ts",
  "search/minisearch/client": "src/search/minisearch/client.ts",
  "search/flexsearch/index": "src/search/flexsearch/index.ts",
  "search/flexsearch/client": "src/search/flexsearch/client.ts",
  "search/zbsearch/index": "src/search/zbsearch/index.ts",
  "search/zbsearch/client": "src/search/zbsearch/client.ts",
  og: "src/plugins/og-image.ts",
  "image/self-hosted": "src/image/self-hosted.ts",
  "entry-client": "src/app/entry-client.ts",
  "site-app": "src/app/site-app.ts",
  "entry-server": "src/server/entry-server.ts",
  negotiation: "src/server/negotiation.ts",
  "static-files": "src/server/static-files.ts",
  "internal/server": "src/server/internal.ts",
  "site-config": "src/cli/site-config.ts",
  generate: "src/server/generate.ts",
  "collections-fallback": "src/content/collections-fallback.ts",
  "search/minisearch/modules": "src/search/minisearch/modules.ts",
  "search/zbsearch/database": "src/search/zbsearch/database.ts",
};
const { "highlight/shiki": shiki, ...runtime } = entries;
const IMAGE = /[\\/]src[\\/]app[\\/]image\.ts$/;
const OUTPUTS = /[\\/]src[\\/]app[\\/]outputs\.ts$/;
const entryFiles = new Set(Object.values(entries).map((file) => path.resolve(file)));

export default defineConfig([
  {
    ...shared,
    entry: {
      ...runtime,
      vite: "src/vite/index.ts",
      typography: createRequire(import.meta.url).resolve("@fumadocs/tailwind/typography"),
      cli: "src/cli/bin.ts",
      "type-check": "src/markdown/type-check/index.ts",
      "type-check/vue": "src/markdown/type-check/vue.ts",
      "type-check/vue/jsx-runtime": "src/markdown/type-check/jsx-runtime.ts",
    },
    platform: "neutral",
    deps: { alwaysBundle: bundled, onlyBundle: false, neverBundle: external },
    onSuccess: async ({ cwd }) => (await import("../../scripts/notices.ts")).writeNotices(cwd),
    // Rolldown documents that the groups below, which leave out the dependencies of their modules
    // (`includeDependenciesRecursively: false`), need an entry that may export more than its own exports.
    inputOptions: { preserveEntrySignatures: "allow-extension" },
    outputOptions: {
      codeSplitting: {
        groups: [
          {
            // Split by module, Rolldown put what only `vuesho/internal` uses in a chunk of its own, 725 B gzip more on
            // the first page.
            name: "app",
            test: (id) =>
              /[\\/]src[\\/]app[\\/].+(?<!\.d)\.ts$/.test(id) &&
              !IMAGE.test(id) &&
              !OUTPUTS.test(id) &&
              !entryFiles.has(path.resolve(id)),
            includeDependenciesRecursively: false,
          },
          {
            // `github-slugger` declares no `sideEffects`, so in the app's chunk it would load on every page.
            name: "outputs",
            test: OUTPUTS,
            includeDependenciesRecursively: false,
          },
          {
            // A site's build places a chunk of this package whole, so in the app's chunk it would load on every page.
            name: "image",
            test: IMAGE,
            includeDependenciesRecursively: false,
          },
          {
            // `github-slugger` declares no `sideEffects`, so in the app's chunk it would load on every page.
            name: "heading-ids",
            test: /[\\/]src[\\/]markdown[\\/]heading-ids\.ts$/,
            includeDependenciesRecursively: false,
          },
        ],
      },
    },
  },
  {
    ...shared,
    // A module that imports `shiki`, an optional peer, fails to build in a site without it, so no chunk may share it.
    entry: { "highlight/shiki": shiki },
    platform: "neutral",
    clean: false,
    deps: { alwaysBundle: bundled, onlyBundle: false, neverBundle: external },
  },
  {
    ...shared,
    ...sourcesBuild(sources),
    deps: { onlyBundle: false, neverBundle: external },
  },
]);
