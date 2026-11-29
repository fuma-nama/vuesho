---
title: Config Reference
description: Options for vuesho.config.ts, the recommended preset and the Vite plugin.
---

[`vuesho.config.ts`](/#config-file) exports a site, created in three calls:

```ts title="vuesho.config.ts"
import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource(), {
  // The content options: languages, slugs, icons, the page tree.
})
  .plugins(recommendedPreset())
  .config({
    site: { name: "Acme Docs", baseUrl: "https://docs.acme.dev" },
    head: [],
    ui: { layoutProps: {}, colorMode: {} },
    markdown: {},
  });
```

## `createSite()`

The first argument is the content: one [source](/content-sources), or an object of sources by key, like `{ docs: docs.toSource(), blog: blog.toSource() }`. The second argument holds the content options, for every source:

<auto-type-table name="ContentOptions" type='NonNullable<Parameters<typeof import("vuesho/config").createSite>[1]>' />

## `.plugins()`

`.plugins()` takes your plugins, in order. It flattens arrays, skips `false`, `null` and `undefined`, and calls a function with the site's sources, so a plugin can read them at start:

```ts title="vuesho.config.ts"
createSite(docs.toSource()).plugins(
  recommendedPreset(),
  process.env.ANALYTICS === "1" && analyticsPlugin(),
);
```

[Plugin API](/plugin-api) covers writing a plugin.

## `.config()`

### `site`

<auto-type-table name="SiteConfig" type='NonNullable<Parameters<ReturnType<typeof import("vuesho/config").createSite>["config"]>[0]["site"]>' />

`site.baseUrl` is your deployed site's origin, without a base path. The sitemap, the RSS feed, canonical links and Open Graph images need it, as [SEO](/seo#site-url) shows. `site.languages` names each language on a site with [i18n](/i18n#name-the-languages-step).

### `head`

[Head tags](/seo#head-tags) for every page, or a function that returns a page's tags.

### `ui`

```ts title="vuesho.config.ts"
createSite(docs.toSource()).config({
  ui: {
    // The navbar, its links and the sidebar tabs of every layout.
    layoutProps: { nav: { title: "Acme" } },
    // The color mode before the reader picks one.
    colorMode: { default: "dark" },
    // The UI's texts, over its language packs.
    translations: { "On this page(table of contents)": "Contents" },
  },
});
```

Each option has a guide:

- `layoutProps`: [Navigation](/navigation)
- `colorMode`: [Color Mode](/styling#color-mode)
- `translations`: [UI Translations](/i18n#ui-translations)

<auto-type-table name="LayoutProps" type='import("vuesho/config").LayoutProps' />

<auto-type-table name="ColorModeOptions" type='NonNullable<NonNullable<Parameters<ReturnType<typeof import("vuesho/config").createSite>["config"]>[0]["ui"]>["colorMode"]>' />

### `markdown`

How pages compile. A [collection](/markdown/collections#markdown-options) can override these options.

<auto-type-table name="MarkdownOptions" type='import("vuesho/markdown").MarkdownOptions' />

The `slug` module exports a function that returns a heading's ID from its text:

```ts tab="vuesho.config.ts"
createSite(docs.toSource()).config({
  markdown: { slug: "src/slug.ts" },
});
```

```ts tab="src/slug.ts"
export default (text: string) => text.trim().toLowerCase().replaceAll(" ", "_");
```

## `recommendedPreset()`

`recommendedPreset()` returns the plugins that most sites want. Each key turns its plugin off with `false`, and most keys also take that plugin's options:

```ts title="vuesho.config.ts"
createSite(docs.toSource()).plugins(
  recommendedPreset({
    // Each plugin is on by default: `false` turns it off, and an object passes its options.
    codeTabs: false, // Code blocks with `tab` become tabs
    npm: {}, // `npm` code blocks become a tab per package manager
    search: {}, // Search with MiniSearch
    sitemap: {}, // sitemap.xml, with `site.baseUrl`
    robots: {}, // robots.txt
    rss: {}, // An RSS feed, with `site.baseUrl`
    llms: {}, // llms.txt and each page's Markdown
    linkValidation: {}, // Fails the build on a dead link
    image: false, // Vercel's and Netlify's image optimizers
  }),
);
```

To [replace one of the preset's plugins](/plugins#replacing-a-plugin), turn it off with the preset's option and add the other plugin.

<auto-type-table name="RecommendedPresetOptions" type='import("vuesho/config").RecommendedPresetOptions' />

## Vite Plugin

`vite.config.ts` is optional. Write one to pass options to the Vuesho plugin, add other Vite plugins, or set [Nitro options](https://nitro.build/config) under `nitro`:

```ts title="vite.config.ts"
import { defineConfig } from "vite";
import vuesho from "vuesho/vite";

export default defineConfig({
  plugins: [vuesho({ trailingSlash: true })],
  nitro: { preset: "vercel" },
});
```

With this file, `vite dev`, `vite build` and `vite preview` work like the [CLI](/cli).

<auto-type-table name="VueshoOptions" type='NonNullable<Parameters<typeof import("vuesho/vite").default>[0]>' />
