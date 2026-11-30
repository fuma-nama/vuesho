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
