## @vuesho/python@0.3.0

### Python Docstrings

- `Raises`, `Warns`, `Yields` and `Receives` sections render as typed lists.
- `*args` and `**kwargs` parameters keep their descriptions.
- Keyword-only parameters after `*args` no longer get an extra `*` or `/`, and positional-only parameters keep their `/`.

### Code Blocks of Markdown-it Sources

- `highlightCodeBlocks()` from `vuesho/markdown` highlights code blocks of a markdown-it document with the site's code themes.
- Code blocks in Obsidian notes and Python docstrings keep their info string meta, like `title="app.ts"`, and support notations like `// [!code highlight]`.

## @vuesho/python@0.2.0

### Tailwind CSS Built In

- A Tailwind CSS class works in any file of a site, like a custom page, a component or a Markdown page, with no setup.
- `src/theme.css` can use the directives of Tailwind CSS, like `@theme`, after its `@import "vuesho/style/<preset>.css"`.
- A site that set up Tailwind CSS removes `tailwindcss()` from `vite.config.ts`, and imports `vuesho/style/ui.css` in place of `vuesho/css/preset.css`, `shared.css` and `layouts/*`.
- A plugin package ships no list of its classes: its `stylesheet` names the files that hold them with `@source`.

## @vuesho/python@0.1.0

### First Release
