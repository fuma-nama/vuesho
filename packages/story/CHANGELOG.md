## @vuesho/story@0.4.0

### TypeScript 7.1

- `@vuesho/typescript` and `@vuesho/story` run on TypeScript 7.1, which they install themselves: a site no longer installs `typescript@6` for them.
- The props of a `.vue` file are read through the content mapper that `tsconfig.json` lists for it, like `@vue/content-mapper`. A table or a story of a `.vue` file without one fails and names the fix.
- `transform` and `typeSimplifier` of `autoTypeTablePlugin()` receive the types and the checker of the TypeScript 7 API (`typescript/sync`), and `this.project` in place of `this.program`.
- `@vuesho/typescript/vue` is removed. A package that reads components like `@vuesho/story` takes `createProject()` and `readComponent()` from `@vuesho/typescript`.

### Type Tables of Components

- A default from a destructure of `defineProps()`, like `const { size = "md" } = defineProps()`, shows as the default value of its prop.
- A type of literals lists them as TypeScript 7 orders them, like `"outline" | "solid"`.
- The description of a row shows its links as TypeScript 7 writes them, like `the docs (https://vuesho.dev)`, while a tag keeps them as Markdown links.

## @vuesho/story@0.3.0

### Language Packs in 77 Languages

- The UI, AI chat, API docs and story panel have texts in 77 languages.
- The server loads only the packs of the site's languages.
- A plugin's `translations` accepts lazy loaders, like `ja: () => import("./ja.json").then((pack) => pack.default)`.
- `apiDocumentsPlugin()` accepts the same lazy format.

## @vuesho/story@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/story@0.1.0

### First Release
