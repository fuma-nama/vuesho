## @vuesho/obsidian@0.4.0

### Books in Other Languages

- `epubPlugin({ lang })` makes a book of a language's pages, with that language's site name and language tag.
- A `lang` that isn't a language of the site fails the build.

### Obsidian Links

- Links to notes whose names have `%` or `#`, like `[[100%]]` and `[API](C%23.md#C%23%20API)`, lead to their pages and headings.
- Images and files of the vault whose names have spaces or `%` load.

### Local Files

- Images and files whose names have spaces load, in Markdown and in HTML documents.
- `src()` of `createLocalContent()` gives a site path, like `/files/my img.png`, in place of an encoded URL. Encode it with `addBasePath()`.

### Python API Reference

After you run `pip install ./node_modules/@vuesho/python` and `fumapy-generate` again:

- A class that inherits its constructor shows the constructor's parameters.
- A function shows every return value that its docstring documents.
- Return types keep their type arguments, like `list[int]`.
- Documented attributes that are set at runtime show, and undocumented private attributes are hidden.

### Blog Tags

- A post counts once for tags that differ only in case, like `News` and `news`.

### 75 More Languages

- The texts of the blog and of the feedback form come in 75 more languages, 77 in all.

### Mintlify Icons

- Icons of docs.json named by an alias of Lucide, like `alert-triangle`, or by a Font Awesome name like `warning` or `circle-question`, show.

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
