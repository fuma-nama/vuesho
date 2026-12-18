## create-vuesho@0.2.0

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

## create-vuesho@0.1.3

### Landing Page

- A new site has a landing page at `/`, with its docs under `/docs`.

### Linter

- `--lint` adds Oxlint to a new project, in place of `--linter`. Biome is no longer offered.

## create-vuesho@0.1.1

### New Sites Leave Lucide Out

- A new site no longer installs `@lucide/vue` or adds `lucideIconsPlugin()`: import icons from the library you choose, or add the plugin to use Lucide names.

## create-vuesho@0.1.0

### First Release
