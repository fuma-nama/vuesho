## @vuesho/obsidian@0.3.0

### Obsidian Syntax

- A callout without a title, like `> [!note]`, shows its body without an empty title.
- Callout types with hyphens, like `[!Custom-Question-Type]`, are recognized.
- A block ID must follow a space or start a line, so `10^-3` stays text.
- Links to headings with encoded characters, like `#R%26D`, reach `## R&D`.
- Links find notes and files regardless of case.

### Code Blocks of Markdown-it Sources

- `highlightCodeBlocks()` from `vuesho/markdown` highlights code blocks of a markdown-it document with the site's code themes.
- Code blocks in Obsidian notes and Python docstrings keep their info string meta, like `title="app.ts"`, and support notations like `// [!code highlight]`.

## @vuesho/obsidian@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/obsidian@0.1.0

### First Release
