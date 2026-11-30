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
| `themeConfig.sidebar`  | Folders, ordered by [`meta.json`](/navigation)                      |
| `themeConfig.nav`      | [Navbar links](/navigation#navbar) in `ui.layoutProps`              |
| `.vitepress/theme`     | [`src/theme.ts`](/theme)                                            |
| Default theme slots    | [Layout slots](/theme#slots)                                        |
| `layout: home`         | `layout: home`, or a [custom page](/custom-pages)                   |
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

## Converting Pages

Vuesho doesn't read VitePress's `:::` containers, code groups or includes, so convert them:

````md tab="VitePress"
# Installation

::: tip
Vitest requires Vite 6 or later.
:::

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

<Callout type="info">
Vitest requires Vite 6 or later.
</Callout>

```npm
npm i -D vitest
```

## Writing Tests [#writing]

<include>./parts/first-test.md</include>
````

### Containers

```md tab="VitePress"
::: warning Watch out
This API is experimental.
:::

::: details See the config
The config lives in `config.ts`.
:::
```

```md tab="Vuesho"
<Callout type="warn" title="Watch out">
This API is experimental.
</Callout>

<Accordions>
<Accordion title="See the config">
The config lives in `config.ts`.
</Accordion>
</Accordions>
```

`::: info` and `::: tip` become `type="info"`, and `::: danger` becomes `type="error"`.

GitHub alerts (`> [!NOTE]`) don't render either. Convert each alert to a `<Callout>`: `[!NOTE]`, `[!TIP]` and `[!IMPORTANT]` become `type="info"`, `[!WARNING]` becomes `type="warn"`, and `[!CAUTION]` becomes `type="error"`.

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
