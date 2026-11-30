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

// The public modules of the UI (`uiModules()` of `scripts/package.ts`): those that port a public module of Fumadocs or
// Fumapress that a site has a use for, those that the docs have a site or a plugin import, and those that hold state a
// page must have once, like the scroll lock of the drawer. The contexts of the layouts, `layouts/<name>/client`, are
// public too: a slot copied with `vuesho add` imports its layout's context from them by name, so the copy keeps working
// with the context that the package's layout provides as the package updates, where a private copy would go stale.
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

/**
 * The paths of `exports` by their files in `src`: the UI and the theme, which build into `dist` at their paths in `src`,
 * and the stylesheets, which ship as they are (`sourcesBuild()` of `scripts/package.ts`).
 */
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
};

// The loader of Fumadocs, which the build bundles, imports `react` and `react-dom/server.edge`, so those resolve to shims.
const shared: UserConfig = {
  ...BUILD_DEFAULTS,
  dts: true,
  // tsdown writes `exports` and `inlinedDependencies` of `package.json` from this one object, since it merges those of
  // all the builds. The map lists the entries, except the files that are loaded by path, like by the Vite plugin, the
  // binary or the preset stylesheet, and adds the paths of `sources`, whose build exports nothing, and the stylesheets
  // of `scripts/build-css.ts`.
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
    customExports: (generated) => ({
      ...generated,
      ...sourceExports(sources),
      "./style/*": "./dist/style/*",
    }),
  },
  alias: {
    react: REACT_SHIM,
    "react-dom/server.edge": path.resolve("src/shims/react-dom-server.ts"),
  },
};
const bundled = [/^fumadocs-core/, /^@fumadocs\/tailwind/];
/**
 * These types stay imports of the site's own packages, which are optional peers. The trees of a highlighter and the
 * transformers of Shiki must use the site's copies, because those carry the module augmentations of the site's
 * packages, which a copy bundled into the declarations wouldn't have.
 */
const sharedTypes = ["hast", "@shikijs/types"];
/**
 * What every build leaves as imports: the types of the site's packages, the virtual modules of the plugin, which the
 * site's Vite resolves, the modules of `#vuesho/`, which its plugins serve and `imports` of `package.json` names elsewhere,
 * and the other entries of this package, by name, like `vuesho/client`, so a page has one copy of each. The search clients of Algolia and Orama Cloud are the site's, which the dialogs of `src/ui` take, so their types
 * stay imports too, and so does the type of a plugin of Vue's language tools, which load `vuesho/type-check`. The
 * builtins of Node, which the modules that run in Node import, are imports, since the neutral platform resolves none.
 */
const external = [
  ...sharedTypes,
  /^node:/,
  /^algoliasearch(\/|$)/,
  /^@orama\/core(\/|$)/,
  /^@vue\/language-core$/,
  /^virtual:vuesho\//,
  /^vuesho\//,
  /^#vuesho\//,
];

/**
 * The entries of the package, by their names in `dist`. First come those of the runtime of the app, which `exports` of
 * `package.json` lists and tests resolve to their sources. Then come the files that the Vite plugin and the
 * binary load by path. No import checks those paths, so `resolveBuiltFile()` of `src/vite/deps.ts` takes their names from this
 * map, and a rename is a type error.
 */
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
  search: "src/search/index.ts",
  markdown: "src/markdown/index.ts",
  // The rules of GFM that markdown-it lacks, without the compiler, so they run in the browser too, like in the AI chat.
  "markdown/gfm": "src/markdown/gfm.ts",
  // Each of these plugins is an entry of its own, because the Lucide one imports `@lucide/vue`, an optional peer.
  "lucide-icons": "src/plugins/lucide-icons.ts",
  "status-badges": "src/plugins/status-badges.ts",
  // Each engine is an entry of its own, because those of ZBSearch and FlexSearch import optional peers.
  "search/minisearch/index": "src/search/minisearch/index.ts",
  "search/minisearch/client": "src/search/minisearch/client.ts",
  "search/flexsearch/index": "src/search/flexsearch/index.ts",
  "search/flexsearch/client": "src/search/flexsearch/client.ts",
  "search/zbsearch/index": "src/search/zbsearch/index.ts",
  "search/zbsearch/client": "src/search/zbsearch/client.ts",
  // The handler of the Open Graph images imports `takumi-js`, an optional peer.
  og: "src/plugins/og-image.ts",
  // The image optimizer of the server imports `sharp`, an optional peer.
  "image/self-hosted": "src/image/self-hosted.ts",
  // The app, which the Vite plugin gives the site's Vite: the script that starts it in the browser, the module that
  // renders every page, and the server. They are built with the runtime, so a site has one copy of each module they
  // share.
  "entry-client": "src/app/entry-client.ts",
  "site-app": "src/app/site-app.ts",
  "entry-server": "src/server/entry-server.ts",
  // The plugin of Nitro that applies what the `build` hooks negotiated, which the Nitro module adds to the server of a
  // build that has some (`vite/nitro.ts`).
  negotiation: "src/server/negotiation.ts",
  // The plugin of Nitro that serves the files of the output as the site serves its pages, on a preset whose server
  // serves them (`vite/nitro.ts`).
  "static-files": "src/server/static-files.ts",
  // The server's runtime of the client build, which the code of `virtual:vuesho/assets` imports (`assets/vite.ts`).
  "internal/server": "src/server/internal.ts",
  // The Vite config of a site without one, which the binary gives Vite as a file. It runs in Node, and is a script
  // that runs when it loads, so it is an entry of its own in the folder of its feature. Through a barrel its code
  // would be dropped, since the package declares no side effects.
  "site-config": "src/cli/site-config.ts",
  // The generation of the files of a build with its built server, which `vite/nitro.ts` runs, and a test runs in Node's
  // own loader, since Vitest's would resolve the imports of the server itself (`test/server/service-deps.test.ts`).
  generate: "src/server/generate.ts",
  // The module that `#vuesho/collections` of `package.json` names, where no plugin of Vuesho serves it.
  "collections-fallback": "src/content/collections-fallback.ts",
  // The modules that `#vuesho/minisearch-modules` and `#vuesho/zbsearch-database` of `package.json` name, where
  // `minisearchPlugin()` or `zbsearchPlugin()` serves none.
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
    // The runtime and what runs in Node are one build, so the compiler of Markdown, which the Vite plugin and the server
    // both run, is one copy, in chunks they share.
    entry: {
      ...runtime,
      vite: "src/vite/index.ts",
      typography: createRequire(import.meta.url).resolve("@fumadocs/tailwind/typography"),
      // The binary is a script that runs when it loads, so it is an entry in the folder of its feature.
      cli: "src/cli/bin.ts",
      // The language plugin of pages, which Vue's language tools load in the editor and in `vue-tsc`.
      "type-check": "src/markdown/type-check.ts",
    },
    platform: "neutral",
    deps: { alwaysBundle: bundled, onlyBundle: false, neverBundle: external },
    // tsdown calls it once `package.json` has the `inlinedDependencies` of all the builds.
    onSuccess: async ({ cwd }) => (await import("../../scripts/notices.ts")).writeNotices(cwd),
    // Rolldown documents that the groups below, which leave out the dependencies of their modules
    // (`includeDependenciesRecursively: false`), need an entry that may export more than its own exports.
    inputOptions: { preserveEntrySignatures: "allow-extension" },
    outputOptions: {
      codeSplitting: {
        groups: [
          {
            // The app, its router and its composables, which `vuesho/client` and `vuesho/internal` export, form one
            // chunk that a page loads as one file. Split by module, Rolldown put what only `vuesho/internal` uses in a
            // chunk of its own, which made the first page 725 B gzip larger. The modules the app imports stay in the
            // chunks they share with the other entries, and the declarations stay with the types. The group holds the
            // modules of `src/app/` and its folders, except the files of the entries above, like those `vuesho/client`
            // and `vuesho/internal` are built from, and `Image` and the output components, below.
            name: "app",
            test: (id) =>
              /[\\/]src[\\/]app[\\/].+(?<!\.d)\.ts$/.test(id) &&
              !IMAGE.test(id) &&
              !OUTPUTS.test(id) &&
              !entryFiles.has(path.resolve(id)),
            includeDependenciesRecursively: false,
          },
          {
            // The components that compiled pages render around their content, which `vuesho/internal` exports. Only
            // pages whose heading ids or outputs depend on their render import them, and `MdHeading` imports
            // `github-slugger`, which declares no `sideEffects`, so in the app's chunk both would load on every page.
            name: "outputs",
            test: OUTPUTS,
            includeDependenciesRecursively: false,
          },
          {
            // `Image` is a chunk of its own, since a site's build places a module, which a chunk of this package is to
            // it, whole: in the chunk of the app, it would be in every page, while only the pages that render an image
            // use it.
            name: "image",
            test: IMAGE,
            includeDependenciesRecursively: false,
          },
          {
            // The ids of the headings of a page that depend on its props, which `vuesho/internal` exports. Only the
            // component of such a page imports them, with `github-slugger`, which declares no `sideEffects`. In a
            // chunk of the app, a site's build would keep the import of the slugger in every page, once another
            // module of the site uses it.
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
    // `highlight/shiki` is a build of its own. A module that imports `shiki`, an optional peer, fails to build in a site
    // without it, even where nothing calls the import. A chunk it shared with another entry, like the default code
    // themes of the Markdown compiler, would bring the import there.
    entry: { "highlight/shiki": shiki },
    platform: "neutral",
    clean: false,
    deps: { alwaysBundle: bundled, onlyBundle: false, neverBundle: external },
  },
  {
    ...shared,
    ...sourcesBuild(sources),
    deps: { onlyBundle: false, neverBundle: external },
    // The stylesheets compile the classes of the UI and the theme, which this build holds.
    onSuccess: async ({ cwd }) => (await import("./scripts/build-css.ts")).buildCss(cwd),
  },
]);
