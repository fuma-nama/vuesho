## @vuesho/twoslash@0.4.0

### Twoslash on TypeScript 7.1

- Twoslash runs on TypeScript 7.1, which `@vuesho/twoslash` installs, so a site no longer needs `typescript@6` and `twoslash-vue`.
- `vue` code blocks are read by `@vue/content-mapper` on the project's TypeScript 7.1: install both in the project.
- The names of the `<template>` of a `vue` block show their types, and its errors show at their place in the template.
- `@vue-ignore` and `@vue-expect-error` work in `vue` blocks, and an expect comment that hides no error is an error.
- The code blocks of the pages that build together are type-checked in one batch.
- A call shows the signature it resolves to, and a property shows the name of its owner, like `player.name`.
- `// @showEmittedFile: index.d.ts` shows another file that `// @showEmit` emits, like the declarations.
- `completionIcons` and `customTagIcons` add to the default icons instead of replacing them all.
- `twoslashPlugin()` takes only its own options: `langs`, `langAlias`, `disableTriggers`, `filter`, `twoslasher`, `includesMap`, `onTwoslashError` and `onShikiError` are removed, with `shouldGetHoverInfo`, `filterNode` and `vueCompilerOptions` of `twoslashOptions`.
- `explicitTrigger: false` applies Twoslash to every TypeScript, JavaScript, JSON and Vue block, except one with `no-twoslash` in its meta.
- A `typesCache` has only `read(code, lang, options)` and `write(code, lang, options, result)`, with the result of the new twoslasher, `{ code, nodes }`.
- `twoslashFileCache()` keeps the results of each version of `@vuesho/twoslash`, TypeScript and `@vue/content-mapper` apart, so an upgrade runs the blocks again.

## @vuesho/twoslash@0.1.0

### First Release
