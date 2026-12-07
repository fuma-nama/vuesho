## @vuesho/ai@0.3.0

### Language Packs in 77 Languages

- The UI, AI chat, API docs and story panel have texts in 77 languages.
- The server loads only the packs of the site's languages.
- A plugin's `translations` accepts lazy loaders, like `ja: () => import("./ja.json").then((pack) => pack.default)`.
- `apiDocumentsPlugin()` accepts the same lazy format.

### Links to Files

- Links to pages with `#` or `?` in the file name, written encoded like `./c%23.md`, resolve correctly.
- The WebMCP `read_page` tool reads these pages.

### Blocked Storage

- Banners, tabs with a `groupId` and the AI chat's draft work in browsers that block storage.

### Page Actions

- The page actions send the page URL without its query and hash.

### WebMCP `list_pages`

- `webmcpPlugin()` registers a `list_pages` tool that lists pages in the current language with descriptions.
- Tools have titles and cancel in-flight requests when the agent cancels a call.

### AI Chat

- Code blocks in MDX highlight as MDX in the chat's answers.
- Works with `ai` 7.1.

## @vuesho/ai@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/ai@0.1.1

### Typed Themes

- `vuesho/theme/default`, `baseTheme` and the themes of the search and Open Graph plugins are typed as themes in a site's type check, where they were a type that TypeScript couldn't find.
- The `renderPart` slot of the AI chat types its `part`, which named a type that TypeScript couldn't find.

## @vuesho/ai@0.1.0

### First Release
