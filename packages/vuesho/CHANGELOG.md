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
