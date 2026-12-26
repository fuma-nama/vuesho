## vuesho@0.4.1

### Stable Nitro 3

- Sites build and run on the stable release of Nitro 3, instead of a release candidate.
- Nitro recommends Vite 8.4.5 or later, and logs a warning on older versions.

## vuesho@0.4.0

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

- Vuesho's packages are built and type-checked with TypeScript 7.1.
- A site type-checks with `tsc --runExternalCode --noEmit` and `@vue/content-mapper`, in place of `vue-tsc` and TypeScript 6.
- A component whose prop types come from the site's own files builds without TypeScript.
- A component that takes its prop types from a package, like `HTMLAttributes` of `vue`, builds with `@typescript/typescript6`, which `vuesho add` installs with the UI that needs it. Without it, the build names the fix.
- New sites have the setup of TypeScript 7.1.

### Type Checking of Pages

- `vuesho/type-check` is a plugin of `@vue/content-mapper`: list it in the `contentMappers` of `tsconfig.json`, with `"format": "vuesho"` and `"lib": "vuesho/type-check/vue"` for `.md` files, in place of `vueCompilerOptions`.
- An `<include>` of a `.md` file reports a missing, unknown or wrong prop of that file at its tag.
- An entry of a page that lacks its format or its `lib` is an error at the start of the page, and so is a check before `vuesho prepare`, which names the command.
- The markdown-it plugins of `vuesho/type-check` resolve from the nearest `tsconfig.json` above a page, whichever page the check reads first.

### Props as JSON

- A theme's component of a body accepts the props as the browser receives them for a hast tree, like `{ tree: Root }`.
- An interface of no members, like `Data` of hast, stays an object in the props of a body and in page data, instead of a string.

## vuesho@0.3.2

### Errors in Markdown Forms

- An error from `markdown` in a custom page's `defineOptions()` names the page's file and URL.
- When a Markdown form fails because of another Vuesho error, the message keeps that error's file, line and error code.

### Components with Two Markdown Forms

- A component with two Markdown forms, like `markdown` in both `defineOptions()` and `export default`, fails when the site starts or builds, naming the file and the fix.

### Custom Pages in `vuesho dev`

- Editing `markdown` in `defineOptions()` of a custom page, or of a component whose Markdown the page includes with `component()`, updates the page's Markdown version without a restart.
- Editing what a custom page imports for `definePage()`, like its title or a function that `props`, `data` or `staticParams` call, updates the page without a restart.

### Scoped Styles

- Components with a Markdown form or in Vapor mode, including custom pages, keep their scoped styles in a production build.

### Dynamic Components in Markdown Pages

- `<component :is="open ? Panel : null">` renders nothing while `open` is false, even with content inside, instead of failing the page, its Markdown version or the search index.
- `<component :is />`, short for `:is="is"`, renders the component that `is` names in the page's Markdown version and the search index, where both failed.
- A `<component>` without `is` fails in `vuesho build` and `vuesho dev`, naming the file, the line and the fix.

### Invalid `markdown` Options

- In a `.vue` file, a `markdown` option that isn't written as a function, like `markdown: "Text."`, fails in `vuesho build` and `vuesho dev`, naming the file, the line and the fix.
- A `markdown` option that isn't a function when a page renders, like one set to an imported string, fails with an error that names the custom page's file or the component.

## vuesho@0.3.1

### Open Graph Images

- `ogImagePlugin()` writes PNG images by default, at URLs like `/guide/install.png`, which builds a site with many images faster. Pass `format: "webp"` for the smaller WebP files.

### Build Speed

- Sites with thousands of pages build faster.

## vuesho@0.3.0

### Typed `slugs` for One Source

- With one source, like `createSite(notion.source(...), { slugs })`, `slugs` receives the page data with its type, not `never`.

### Numbered Steps

- With `stepsPlugin()`, a heading that starts with a number, like `## 1. Install`, is a step, shown without its number.

### Heading IDs without Their Syntax

- Heading IDs and search leave out `[step]`, the step number, `[!toc]` and `[toc]`. For example, `## Changelog [!toc]` gets `#changelog` and `### Install [step]` gets `#install`.
- Links to old anchors like `#install-step` need updating.
- `<include>` finds a section under such a heading by its new ID.

### Language Packs in 77 Languages

- The UI, AI chat, API docs and story panel have texts in 77 languages.
- The server loads only the packs of the site's languages.
- A plugin's `translations` accepts lazy loaders, like `ja: () => import("./ja.json").then((pack) => pack.default)`.
- `apiDocumentsPlugin()` accepts the same lazy format.

### Links to Files

- Links to pages with `#` or `?` in the file name, written encoded like `./c%23.md`, resolve correctly.
- The WebMCP `read_page` tool reads these pages.

### Relative Links with a Query

- A link to a file with a query, like `./install.md?tab=npm#usage`, leads to its page and keeps the query and the hash.

### Smaller ZBSearch Index

- The `zbsearchPlugin()` index uses less memory and downloads smaller. It needs `zbsearch` 4.0.4 or later.

### Code Blocks of Markdown-it Sources

- `highlightCodeBlocks()` from `vuesho/markdown` highlights code blocks of a markdown-it document with the site's code themes.
- Code blocks in Obsidian notes and Python docstrings keep their info string meta, like `title="app.ts"`, and support notations like `// [!code highlight]`.

### Pages Named with `%`, `?` or `#`

- Pages with `%`, `?` or `#` in their path have them escaped in their URL, like `/c%23`. Sidebar links, content links, `llms.txt` and the build use the escaped form.
- Route params keep these characters decoded, like `{ slug: "c#" }` at `/blog/c%23`.
- A collection file or custom page with `%`, `?` or `#` in its path fails at startup, since Vite can't load it.

### Included Sections

- `<include>` of a heading keeps its sub-headings, up to the next heading of the same or a higher level.

### Meta Files in Code

- A `meta.ts` of a folder in brackets validates with an asynchronous schema.

### Blocked Storage

- Banners, tabs with a `groupId` and the AI chat's draft work in browsers that block storage.

### Page Actions

- The page actions send the page URL without its query and hash.

### Search Dialog and Table of Contents

- The search dialog fits inside short windows.
- Safari highlights matches in table search results.
- Screen readers skip the table of contents lines.

### Nearest `staticParams` of Path Params

- Each `[name]` takes its values from the nearest `staticParams`: a page's list replaces its folder's, so a page can add a value.
- A `meta.ts` of a folder in brackets runs for each value its pages have, including values only a page lists.
- `staticParams` returned by a `meta.ts` outside a folder in brackets apply to the folders under it.
- `staticParams` of a shared `meta.$.json` apply to folders in brackets.
- A language file takes priority over a shared `$` file, and a shared file over the fallback language's file.

### Page Tree

- A folder without a meta file whose only page is `index.md` is a page in the sidebar.
- Folders without a title sort by their names.
- `llms-full.txt` lists the pages in the order of the page tree.

### Spacious Layout Scrolls the Window

- The Spacious layout scrolls the window instead of the page panel, so back and forward restore the scroll position.
- The table of contents and sticky panels of API pages stay below the panel header.

### Values of Code in Frontmatter and Meta Files

- A `meta.ts` or a page's `frontmatter` export can hold any value, like an icon component.
- A schema output that isn't JSON or a `Date` fails the build, naming the file and the fix.

## vuesho@0.2.0

### Site Logo

- `site.logo` shows an image before the site name in the navbar.

### Layout Links

- The `links` a layout passes in `layoutProps` replace the shared links, instead of adding to them.

### Admonitions Plugin

- `admonitionsPlugin()` renders VitePress containers, Fumadocs directives and GitHub alerts as callouts.

### Open Graph Images

- Images in a language with a non-Latin script use its Noto font, instead of showing boxes.
- `ogImage` in the frontmatter only sets the texts of the drawn image, and no longer takes a `url`. Write the tags of a page's own image with `head`.
- The image template receives `title` and `description`.

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## vuesho@0.1.2

### Smaller Pages

- The first load of a page on the Vitest docs is smaller: a median of 140.5 KB of gzip instead of 145.0 KB.

### Faster Builds

- The build renders up to four pages at once (no more than the machine's cores), so while a page waits for its Open Graph image, the others render. On the tsdown docs, which have an image per page, the pages and their images render in about 3 s instead of 7 s.
- The build reads the sizes of images of other sites while it bundles, so a slow image host holds up less of the build. A size that can't be read still fails the build, as before.
- The Vitest docs build in 3.4 s instead of about 3.7 s, with peak memory of 1.46 GB instead of 1.52 GB.

### Fixes

- A site with `i18n` no longer gets Vue's "Extraneous non-props attributes (languages)" warning in development.

## vuesho@0.1.1

### External Languages

- `site.languages` can have an external language: a key outside the site's languages, with a `label` and a `link`, like a community translation. The language switch lists it after the site's own languages, and it has no pages.
- A site without `i18n` shows a language switch for external languages too, and its URLs stay the same.
- An external language without a `link` fails when the site starts, where it was ignored.

### Slots of the Default Theme

- A theme that extends `vuesho/theme/default` can fill the slots of the docs layout, like `page-bottom`, without importing `vuesho/layouts/docs` for their types.

### Typed Themes

- `vuesho/theme/default`, `baseTheme` and the themes of the search and Open Graph plugins are typed as themes in a site's type check, where they were a type that TypeScript couldn't find.
- The `renderPart` slot of the AI chat types its `part`, which named a type that TypeScript couldn't find.

## vuesho@0.1.0

### First Release
