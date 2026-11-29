---
title: From Fumadocs
description: Move a Fumadocs or Fumapress site to Vuesho.
---

Vuesho ports [Fumapress](https://press.fumadocs.dev) and [Fumadocs UI](https://fumadocs.dev) to Vue, with the same plugin model, markup and Tailwind CSS classes. A Vuesho site depends on neither Fumadocs nor React.

## Concepts

The config follows Fumapress, with Vue in place of React. `vuesho.config.ts` runs only on the server:

| Fumadocs / Fumapress               | Vuesho                                                                            |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `createPress()` from `fumapress`   | `createSite()` from `vuesho/config`, with `.plugins()` and `.config()`            |
| `ui.renderPage`, `renderDefault()` | [Layouts](/layouts) in `src/theme.ts`                                             |
| Views that return React elements   | Views that return props, rendered by a component in the theme                     |
| A plugin's `slots` hook            | A plugin's [theme module](/plugin-api#theme-module)                               |
| The default theme, always on       | `extends: defaultTheme` in `defineTheme()`                                        |
| Custom pages as Server Components  | Vue components in `src/pages/`, with `props` from [`definePage()`](/custom-pages) |

## From MDX to Markdown

Rename a page from `.mdx` to `.md`, and turn its JSX into Vue's template syntax:

```md tab="Fumadocs (MDX)"
---
title: Installation
---

import { Rocket } from "lucide-react";

export const version = "24";

{/* The minimum version */}
<Callout title={`Node.js ${version}`}>Install Node.js first.</Callout>

<Card title="Quick Start" href="/quick-start" icon={<Rocket />} />
```

```md tab="Vuesho (Markdown + Vue)"
---
title: Installation
---

<!-- The minimum version -->

<Callout :title="`Node.js ${version}`">Install Node.js first.</Callout>

<Card title="Quick Start" href="/quick-start">
  <template #icon><Rocket /></template>
</Card>

<script setup>
import { Rocket } from "@lucide/vue";

const version = "24";
</script>
```

### Other Syntax

Directives become components, and JSX conditions and lists become `v-if` and `v-for`. Rewrite a GitHub alert, like `> [!WARNING]`, as a callout too:

```md tab="Fumadocs"
:::warning[Check the version]
Node.js 24 or later.
:::

### 1. Install

<show when={props.framework === "astro"}>
Add the adapter.
</show>

<Card {...card} />

<ul>
  {items.map((item) => (
    <li key={item}>{item}</li>
  ))}
</ul>
```

```md tab="Vuesho"
<Callout type="warn" title="Check the version">
Node.js 24 or later.
</Callout>

### Install [step]

<template v-if="framework === 'astro'">
Add the adapter.
</template>

<Card v-bind="card" />

<ul>
  <li v-for="item in items" :key="item">{{ item }}</li>
</ul>

<script setup lang="ts">
const items = ["npm", "pnpm"];
</script>
```

- The components of `mdx-components.tsx` are `.vue` files in [`src/components/content/`](/markdown/components#custom-components), and a page uses each by its file name.
- `framework` is a [path param](/routing#path-params).
- `[step]` needs [`stepsPlugin()`](/markdown/components#steps).
- Emphasis that ends on CJK punctuation needs [`markdown-it-cjk-friendly`](/markdown#markdown-it-plugins).

### Collections

Collections have different defaults from `fumadocs-mdx`:

- `defineDocs()` reads `content/`, not `content/docs/`. Pass `{ dir: "content/docs" }` to keep the old folder.
- The compiler options are [`markdown`](/markdown/collections), not `mdxOptions` or `satteriOptions`.
- `draft: true` in the frontmatter leaves a page out of the build, but keeps it in `vuesho dev`.

## Packages

Vuesho is the framework, so there's no adapter to install. Each Fumadocs package maps to a part of Vuesho.

### Content and Authoring

| Fumadocs / Fumapress                                           | Vuesho                                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `fumadocs-mdx`, `@fumadocs/content-collections`, `local-md`    | Built-in [collections](/markdown/collections)                                      |
| `@fumadocs/mdx-remote`                                         | [Dynamic sources](/dynamic-rendering)                                              |
| `fumadocs-core/source` and source plugins                      | [Content Sources](/content-sources), `lucideIconsPlugin()`, `statusBadgesPlugin()` |
| `@fumadocs/notion`, `@fumadocs/sanity`, `fumadocs-obsidian`    | `@vuesho/notion`, `@vuesho/sanity`, `@vuesho/obsidian`                             |
| `@fumadocs/basehub`                                            | A [BaseHub source](/content-sources/basehub)                                       |
| `@fumadocs/local-content`, `@fumadocs/local-html`              | [`@vuesho/local-content`](/content-sources/local-files), `@vuesho/local-html`      |
| `@fumapress/blog`, `@fumadocs/changelog`, `@fumapress/tegami`  | `@vuesho/blog`, `@vuesho/changelog`                                                |
| `fumadocs-core/mdx-plugins`, `@fumadocs/satteri`, `image-size` | The built-in [Markdown](/markdown) compiler and image sizes                        |
| `fumadocs-core/highlight`                                      | `vuesho/highlight`                                                                 |
| `fumadocs-docgen`                                              | `npm` code blocks, `<include>`, `v-if` and `ts2jsPlugin()`                         |
| `fumadocs-twoslash`, `@fumadocs/story`                         | `@vuesho/twoslash`, `@vuesho/story`                                                |

### Features and UI

| Fumadocs / Fumapress                                          | Vuesho                                                                  |
| ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `fumadocs-openapi`, `@fumadocs/openapi-standalone`            | [`@vuesho/openapi`](/api-docs/openapi)                                  |
| `@fumadocs/asyncapi`, `@fumadocs/graphql`                     | `@vuesho/asyncapi`, `@vuesho/graphql`                                   |
| `@fumadocs/json-schema`, `@fumari/stf`                        | `@vuesho/api-docs/json-schema`, `@vuesho/stf`                           |
| `fumadocs-typescript`, `fumadocs-python`                      | `@vuesho/typescript`, `@vuesho/python`                                  |
| `fumadocs-ui`, `@fumadocs/base-ui`, `@fumadocs/tailwind`      | The built-in [UI](/theme#ui-components) and color presets               |
| `fumadocs-core/link`, `toc`, `breadcrumb`                     | `Link` from `vuesho/client`, `vuesho/ui/toc` and `vuesho/ui/breadcrumb` |
| `@fumadocs/language`, `@fumapress/language`                   | Built-in [language packs](/i18n#language-packs)                         |
| `fumadocs-core/search`                                        | The built-in [search](/search), and [search services](/search/services) |
| `fumadocs-core/i18n`                                          | Built-in [internationalization](/i18n)                                  |
| `@fumadocs/ai-chat`, `@fumapress/ai`, `fumadocs-core/mcp`     | [`@vuesho/ai`](/ai)                                                     |
| `@fumapress/feedback`, `fumadocs-epub`, `@fumapress/mintlify` | `@vuesho/feedback`, `@vuesho/epub`, `@vuesho/mintlify`                  |
| `create-fumadocs-app`, `create-fumapress`, `fumadocs-preview` | `create-vuesho`, and `vuesho dev` without a config                      |

## Fumadocs CLI

| `@fumadocs/cli`    | Vuesho                                                                |
| ------------------ | --------------------------------------------------------------------- |
| `init`             | `npm create vuesho` inside an existing project                        |
| `add`, `customize` | [`vuesho add`](/cli#vuesho-add), and the `shadcn` color preset        |
| `feature`          | The feature's plugin in `vuesho.config.ts`, or a `create-vuesho` flag |
| `tree`             | `<auto-files>`, with `filesPlugin()`                                  |

## Fumapress Plugins

A `@fumapress/core` plugin that runs only on the server keeps most of its code, since the startup, content, route, page and `build` hooks have the same names. These parts differ:

- **The loader:** use the [loader hooks](/content-hooks#loader-hooks) `transformStorage` and `transformPageTree`, instead of loader plugins from `configureLoader`.
- **`layoutProps`:** receives the language, not the page.
- **The UI hooks `getPageView`, `slots` and `providerProps`:** a view returns props instead of React elements, and the plugin's components go in its [theme module](/plugin-api#theme-module).
- **`getPageBody`** returns a module, `{ html }` or a view, instead of a React node.
- **`createView`** calls `view({ params, lang, request })`, instead of `view(params, { lang })`.
- **The `build` hook** has no `fetch` in its output: read the built files from `files`.
- **`staticPaths`** is `staticParams`, as in content. Each entry is an object of values by param name, like `{ slug: "a" }`, not a list of params in order.

A Vuesho plugin can also add [data routes](/routes#data-routes), [Markdown syntax](/markdown-extensions) and [Nitro options](/plugin-api#nitro-options).

## Not Ported

- `@fumadocs/astro` and `@fumapress/astro`: Vuesho is the framework, so it needs no adapter.
- `@fumadocs/shadcn`: not ported yet.
- Editor Studio: it edits MDX, and can't read Vue's template syntax.
- The Google Drive source: Fumadocs never published it.
- Trieve search: the service [shut down](https://web.archive.org/web/20251009211651/https://www.trieve.ai/blog/trieve-is-being-acquired-by-mintlify) in November 2025.
- A language after the first URL segment: the language is always the first segment, while a [base path](/deploying#base-path) prefixes the whole site.
