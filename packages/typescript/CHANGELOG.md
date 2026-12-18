## @vuesho/typescript@0.4.0

### Pages without a Title

- A page can leave out `title` in its frontmatter. It is named after its file, as in the sidebar: `getting-started.md` is "Getting started".
- A page of a source without a title takes that name too, instead of its last slug.

### JavaScript Tabs in Vuesho

- `ts2jsPlugin()` comes from `vuesho/ts2js` and needs only `@fumari/oxc-wasm`. Import it from there instead of `@vuesho/typescript`, which no longer has it.

### Code Highlighting

- `markdown.highlight.langs` adds languages that Highlights doesn't have, on the server and in the browser.
- Code highlighted in the browser loads only the languages it shows, and `vuesho dev` no longer prepares every language and theme when it starts.
- `createHighlights()` loads languages on demand: call `loadLanguage()` before `codeToHast()`, as `highlightCode()` does.

### Language Detection

- The closest language wins, so `zh-Hant-TW` prefers `zh-Hant` to `zh`.
- A language with `q=0`, like `en, en-US;q=0`, is never chosen, and a malformed range like `q=abc` is ignored.

### UI

- The table of contents and its popover are navigation landmarks named "On this page".
- The root breadcrumb takes the name of its root folder.
- The copy button of a code block without a title lines up with its first line.
- `DynamicCodeBlock` takes `components` directly, in place of `options: { components }`.
- `getBreadcrumbItemsFromPath()` no longer takes the tree as its first argument.
- A layout's own `language-select` slot shows on a site of one language, where the built-in language select stays hidden.

### Plugins

- A `build` hook that emits a file at a path another plugin emitted fails the build, naming both plugins, instead of replacing that file.

### Fixes from Fumadocs 17

- The first page of a root folder links back to the folder's index page.
- `<include>` keeps a code region that contains named regions.

### Search Services

- Algolia filters by a tag with spaces or quotes, and Meilisearch by a tag with commas.
- Orama Cloud: removed the `locale` option, which had no effect.

### TypeScript 7.1

- `@vuesho/typescript` and `@vuesho/story` run on TypeScript 7.1, which they install themselves: a site no longer installs `typescript@6` for them.
- The props of a `.vue` file are read through the content mapper that `tsconfig.json` lists for it, like `@vue/content-mapper`. A table or a story of a `.vue` file without one fails and names the fix.
- `transform` and `typeSimplifier` of `autoTypeTablePlugin()` receive the types and the checker of the TypeScript 7 API (`typescript/sync`), and `this.project` in place of `this.program`.
- `@vuesho/typescript/vue` is removed. A package that reads components like `@vuesho/story` takes `createProject()` and `readComponent()` from `@vuesho/typescript`.

### Type Tables of Components

- A default from a destructure of `defineProps()`, like `const { size = "md" } = defineProps()`, shows as the default value of its prop.
- A type of literals lists them as TypeScript 7 orders them, like `"outline" | "solid"`.
- The description of a row shows its links as TypeScript 7 writes them, like `the docs (https://vuesho.dev)`, while a tag keeps them as Markdown links.

## @vuesho/typescript@0.3.0

### Type Tables

- A `@param` tag without a hyphen, like `@param value The new value`, gives the parameter its description. A hyphen inside the description stays.
- A property of type `boolean`, optional or not, shows `boolean` as its short type instead of `union`.

### JavaScript Tabs as Written

- The JavaScript tab preserves the original formatting: blank lines, quotes and comments stay. A type-only import block no longer ends with `export {};`.
- A block that `disableTrigger` converts but that can't be converted stays TypeScript instead of failing.
- An `enum`, a namespace with values or a parameter property in a `ts2js` block fails the build, since it needs types to run. Before, an `enum` compiled to a function.

## @vuesho/typescript@0.1.2

### Faster Type Tables

- Type tables take less time to build: on the tsdown docs, 96 tables (53 different ones) generate in about 1.0 s instead of 1.15 s.

## @vuesho/typescript@0.1.1

### Links of Doc Comments in Type Tables

- A type table shows `{@linkcode Name}` as code, a `{@link}` or `{@linkplain}` with a text as that text, and a link to a URL as a link, where they showed as written or lost the space before their text.

## @vuesho/typescript@0.1.0

### First Release
