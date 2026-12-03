---
title: From VitePress
description: Move a VitePress site to Vuesho.
---

Like VitePress, Vuesho runs on Vite and compiles Markdown with Vue's template syntax, so most pages need only small changes. To port a whole site, start from the [script that ports the Vitest docs](https://github.com/fuma-nama/vuesho/blob/dev/scripts/bench/port-vitest.ts).

## Concepts

| VitePress              | Vuesho                                                              |
| ---------------------- | ------------------------------------------------------------------- |
| `.vitepress/config.ts` | `vuesho.config.ts`, and `vite.config.ts` for Vite's options         |
| `srcDir`               | `content/`, or [`defineDocs({ dir })`](/markdown/collections)       |
| `themeConfig.sidebar`  | Folders and [meta files](#sidebar)                                  |
| `themeConfig.nav`      | [Navbar links](#navbar)                                             |
| `themeConfig.logo`     | [`site.logo`](/navigation#logo)                                     |
| `.vitepress/theme`     | [`src/theme.ts`](/theme)                                            |
| Default theme slots    | [Layout slots](/theme#slots)                                        |
| `layout: home`         | A [landing page](#home-page)                                        |
| `useData()`            | `usePage()` and the other [composables](/client-api)                |
| Data loaders           | `props` in a [custom page](/custom-pages), or a plugin's data route |
| Dynamic routes         | [Path params](/routing#path-params)                                 |
| `transformPageData`    | A plugin's [`transformPage`](/content-hooks#page-data) hook         |
| Local search           | The built-in [search](/search)                                      |
| `lastUpdated`          | [Git dates](/markdown/collections#last-modified-dates)              |
| `editLink`             | `site.git` in the config                                            |
| `base`                 | Vite's `base`, see [Deploying](/deploying#base-path)                |

By default:

- URLs have no `.html`.
- A relative link to a `.md` file, like `./install.md`, resolves to its page. A link from the root is a URL of the site, and a URL ending in `.md` is a page's [Markdown version](/ai), so VitePress's `/guide/install.md` becomes `./install.md` or `/guide/install`.
- Dead links fail the build.

## Layout and Navigation

### Navbar

VitePress shows `themeConfig.nav` in a top navbar beside the sidebar. The `notebook` layout has that shape: links in the header, and in the sidebar only below `lg`. Set it in [`src/theme.ts`](/layouts#built-in-layouts) and list the links in the config:

```ts tab="src/theme.ts"
import { defineTheme } from "vuesho/theme";
import defaultTheme from "vuesho/theme/default";
import NotebookLayout from "vuesho/layouts/notebook";

export default defineTheme({
  extends: defaultTheme,
  layouts: { default: NotebookLayout },
});
```

```ts tab="vuesho.config.ts"
export default createSite(docs.toSource()).config({
  ui: {
    layoutProps: {
      links: [
        { text: "Guide", url: "/guide", active: "nested-url" },
        { text: "Config", url: "/config" },
      ],
    },
  },
});
```

The default `docs` layout puts the links in its sidebar instead.

### Logo

`themeConfig.logo` becomes `site.logo`:

```ts title="vuesho.config.ts"
createSite(docs.toSource()).config({
  site: { name: "Acme", logo: "/logo.svg" },
});
```

### Sidebar

The folders in `content/` are the sidebar. A `meta.json` (or `meta.ts`) in a folder orders its pages, with separators and links:

```ts title="content/guide/meta.ts"
export default {
  title: "Guide",
  pages: ["---Introduction---", "index", "getting-started", "---Advanced---", "..."],
};
```

See [Navigation](/navigation#folders) for the full syntax.

To write the whole sidebar by hand, like VitePress's `sidebar` array, replace the tree with a [page tree transformer](/content-hooks#page-tree) in the options of `createSite()`:

```ts title="vuesho.config.ts"
createSite(docs.toSource(), {
  pageTree: {
    transformers: [
      {
        root: (root) => ({
          ...root,
          children: [
            { type: "separator", name: "Guide" },
            { type: "page", name: "Install", url: "/guide/install" },
            { type: "page", name: "GitHub", url: "https://github.com/acme/docs", external: true },
          ],
        }),
      },
    ],
  },
});
```

### Home Page

VitePress's `layout: home` draws a hero, features and a footer from frontmatter. In Vuesho a landing page is a Vue component at `src/pages/index.vue`, as described in [Landing Page](/layouts#landing-page). `create-vuesho` generates one with the same parts, so create a site in another folder and copy the file:

```npm
npm create vuesho@latest my-docs
```

The docs then move under `/docs` with `baseSlugs`:

```ts title="vuesho.config.ts"
export default createSite(docs.toSource(), { baseSlugs: ["docs"] });
```

## Converting Pages

Containers and GitHub alerts render with [`admonitionsPlugin()`](/markdown/components#containers-and-alerts), so they need no conversion. Code groups and includes have a different syntax:

````md tab="VitePress"
# Installation

::: code-group

```sh [npm]
npm i -D vitest
```

```sh [pnpm]
pnpm add -D vitest
```

:::

## Writing Tests {#writing}

<!--@include: ./parts/first-test.md-->
````

````md tab="Vuesho"
---
title: Installation
---

```npm
npm i -D vitest
```

## Writing Tests [#writing]

<include>./parts/first-test.md</include>
````

### Containers and Alerts

Add [`admonitionsPlugin()`](/markdown/components#containers-and-alerts) to keep `::: tip`, `::: warning`, `::: danger`, `::: details` and `> [!NOTE]` alerts as they are:

```ts title="vuesho.config.ts"
import { admonitionsPlugin } from "vuesho/markdown";

createSite(docs.toSource()).plugins(recommendedPreset(), admonitionsPlugin());
```

### Code Blocks

````md tab="VitePress"
```ts:line-numbers{2,3} [config.ts]
export default {
  title: "Docs",
  description: "Guides",
};
```

::: code-group

```ts [config.ts]
export default { title: "Docs" };
```

```js [config.js]
export default { title: "Docs" };
```

:::
````

````md tab="Vuesho"
```ts title="config.ts" lineNumbers
export default {
  title: "Docs", // [\!code highlight]
  description: "Guides", // [\!code highlight]
};
```

```ts tab="config.ts"
export default { title: "Docs" };
```

```js tab="config.js"
export default { title: "Docs" };
```
````

Highlight a line with a `[!code highlight]` comment, or a range with `[!code highlight:2]` on its first line. Write an install command as one [`npm` code block](/markdown#code-tabs), as above.

### Includes

```md tab="VitePress"
[[toc]]

<<< @/snippets/example.ts
```

```md tab="Vuesho"
<InlineTOC>On this page</InlineTOC>

<include cwd>snippets/example.ts</include>
```

`cwd` resolves the path from the project root, while VitePress's `@/` starts at its source root. A Markdown include is `<include>./part.md</include>`, as above, and a range of lines, like `{3,10}`, follows the path as in VitePress.

### Page Data

```md tab="VitePress"
{{ $frontmatter.title }} is {{ $params.pkg }}.

<Badge type="tip" text="beta" />

:tada:
```

```md tab="Vuesho"
{{ page.pageData.title }} is {{ pkg }}.

<Badge text="beta" />

🎉

<script setup lang="ts">
import { usePage } from "vuesho/client";

const page = usePage();
const { pkg } = defineProps<{ pkg: string }>();
</script>
```

- `pkg` is a prop of a page with a [path param](/routing#path-params).
- Add a `Badge.vue` to [`src/components/content/`](/markdown/components#custom-components).
- A shortcode like `:tada:` needs [`@mdit/plugin-emoji`](/markdown#markdown-it-plugins).

## Heading IDs

Vuesho and VitePress generate different IDs for some headings:

| Heading        | Vuesho      | VitePress    |
| -------------- | ----------- | ------------ |
| `## test.each` | `#testeach` | `#test-each` |
| `## vi.fn()`   | `#vifn`     | `#vi-fn`     |
| `## 2. Setup`  | `#2-setup`  | `#_2-setup`  |

To keep the existing anchors, add a [slug module](/config#markdown) that copies VitePress's slug function from `@mdit-vue/shared`:

```ts title="src/slug.ts"
const control = /[\u0000-\u001f]/g;
const special = /[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g;
const combining = /[̀-ͯ]/g;

export default (text: string) =>
  text
    .normalize("NFKD")
    .replace(combining, "")
    .replace(control, "")
    .replace(special, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "_$1")
    .toLowerCase();
```

```ts title="vuesho.config.ts"
export default createSite(docs.toSource()).config({
  markdown: { slug: "src/slug.ts" },
});
```

A `[#id]` on a heading still overrides the slug module.

## Server Rendering

Unlike VitePress's dev server, `vuesho dev` renders each page on the server too. Put code that reads `window` or `document` in `onMounted()`.
