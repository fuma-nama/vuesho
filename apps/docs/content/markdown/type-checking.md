---
title: Type Checking
description: Type-check your config and pages.
---

TypeScript checks Markdown pages like `.vue` files, through the content mapper of Vue. It reports errors like an unknown prop, a wrong value type or an undefined name at their line in the page:

```md title="content/index.md" lineNumbers
---
title: Introduction
---

<Callout tpye="warn"> <!-- [!code word:tpye] -->
This can't be undone.
</Callout>
```

```txt
content/index.md(5,10): error TS2353: Object literal may only specify known properties,
and 'tpye' does not exist in type '{ readonly 'aria-activedescendant'?: string | undefined; ... }'.
```

A site created by `create-vuesho` already has the setup below. Run the check with `npm run types:check`.

## Setup

### Install the Packages [step]

TypeScript 7.1 reads `.vue` and `.md` files with `@vue/content-mapper`:

```npm
npm i -D typescript @vue/content-mapper@4.0.0-alpha.13 @types/node
```

### Add a `tsconfig.json` [step]

The `tsconfig.json` sits in the folder of the site, where `vuesho prepare` writes the components of the pages. Vuesho's types need `ES2023` or later, and the Node.js and Vite types. Each entry of `contentMappers` reads the files of its extensions:

```jsonc title="tsconfig.json"
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "strict": true,
    "noEmit": true,
    "skipLibCheck": true,
    // Checks JavaScript files, and `<script setup>` without `lang="ts"`.
    "allowJs": true,
    "checkJs": true,
    "types": ["node", "vite/client"],
  },
  "include": ["*.ts", "src", "content"],
  "contentMappers": [
    // `.vue` files, with the params of custom pages.
    { "package": "@vue/content-mapper", "options": { "plugins": ["vuesho/type-check"] } },
    {
      "package": "@vue/content-mapper",
      "extensions": [".md"],
      "options": {
        // Reads a page as Vuesho compiles it.
        "format": "vuesho",
        // Gives the pages their components.
        "lib": "vuesho/type-check/vue",
        "plugins": ["vuesho/type-check"],
      },
    },
  ],
}
```

### Run the Check [step]

`--runExternalCode` lets TypeScript run the content mappers:

```json title="package.json"
{
  "scripts": {
    "postinstall": "vuesho prepare",
    "types:check": "vuesho prepare && tsc --runExternalCode --noEmit"
  }
}
```

```npm
npm run types:check
```

`vuesho prepare` writes the types of the components that pages use, which the type check and the editor read, and each page reports an error naming it until it has run. Run it again after you add a component or change `vuesho.config.ts`, unless `vuesho dev` is running. The `postinstall` script runs it after each install.

## Checked Syntax

`vuesho/type-check` checks the components and the expressions of each page, and skips code blocks and escaped text, like `\{{ name }}`. It types the [path params](/routing#path-params) of a page, in its template, its scripts and the argument of its `frontmatter` function, and the params of a [custom page](/routing#custom-pages) from its file path.

Each page gets the components of `src/components/content/`, of its collection's folder and of the plugins. A component that the page imports takes priority over one from a folder. A `.vue` file gets none of them, so it imports what it uses.

An [include](/markdown#includes) of a `.md` file passes the props of that file, so a missing prop, an unknown one or a value of the wrong type is an error at the `<include>` tag.

## Editor Support

In VS Code, the [TypeScript (Native Preview)](https://marketplace.visualstudio.com/items?itemName=TypeScriptTeam.native-preview) extension runs the content mappers once its `js/ts.contentMappers.enabled` setting is on, and the pre-release of the [Vue extension](https://marketplace.visualstudio.com/items?itemName=Vue.volar) adds the editor features of Vue.

## Custom Syntax

Some [markdown-it plugins](/markdown#markdown-it-plugins) add syntax that looks like Vue, like KaTeX braces. List them in the `vuesho/type-check` options of the entry of the pages:

```jsonc title="tsconfig.json"
{
  "contentMappers": [
    {
      "package": "@vue/content-mapper",
      "extensions": [".md"],
      "options": {
        "format": "vuesho",
        "lib": "vuesho/type-check/vue",
        "plugins": [
          {
            "name": "vuesho/type-check",
            // Each entry resolves from the folder of the nearest `tsconfig.json` above a page.
            "markdownItPlugins": [
              "@mdit/plugin-katex#katex", // A named export of a package
              "markdown-it-footnote", // The default export of a package
              "./src/syntax.js", // A file
              ["markdown-it-container", "tip"], // A plugin with its options
            ],
          },
        ],
      },
    },
  ],
}
```

## Other Content Folders

For a [collection](/markdown/collections) outside `content/`, add its folder to `include`:

```jsonc title="tsconfig.json"
{
  "include": ["*.ts", "src", "content", "blog"],
}
```
