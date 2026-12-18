## @vuesho/flux@0.4.0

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

## @vuesho/flux@0.3.0

### Animations in CSS

- The layout animates with CSS transitions, without `motion-v`.
- `NavigationPanel` no longer has an `animate` prop. Style it with `class`.
- Animations respect `prefers-reduced-motion`.
- The page fills the layout width.

## @vuesho/flux@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/flux@0.1.0

### First Release
