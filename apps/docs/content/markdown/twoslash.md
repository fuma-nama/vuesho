---
title: Twoslash
description: TypeScript type information in code blocks.
---

[Twoslash](https://twoslash.netlify.app) runs TypeScript on a code block when the site builds, and shows a name's type and doc comment in a popup on hover. Hover one below:

```ts twoslash
import { useColorMode } from "vuesho/client";

const { preference, isDark } = useColorMode();
```

## Setup

### Install the Package [step]

It runs on TypeScript 7.1, which it installs for TypeScript and JavaScript blocks:

```npm
npm i -D @vuesho/twoslash
```

### Add the Plugin [step]

```ts title="vuesho.config.ts"
import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { twoslashPlugin } from "@vuesho/twoslash"; // [!code ++]

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  recommendedPreset(),
  twoslashPlugin(), // [!code ++]
);
```

The plugin adds the popup styles, and works with any [highlighter](/markdown/code-blocks#other-highlighters).

### Write a Code Block [step]

Add `twoslash` after the language of a `ts`, `tsx`, `js`, `jsx`, `json` or `vue` code block. Imports in the block resolve from the project root:

````md
```ts twoslash
const greeting = "Hello";
```
````

## Notations

A Twoslash comment changes what the block shows, and doesn't appear in the output:

| Notation                          | Result                                                                                              |
| --------------------------------- | --------------------------------------------------------------------------------------------------- |
| `// ^?`                           | Shows the type of the name above the caret                                                          |
| `// ^\|`                          | Shows the completions at the caret                                                                  |
| `// ^^^`                          | Highlights the code above the carets                                                                |
| `// @log: text`                   | Adds a message under the line above, and `@warn`, `@error` or `@annotate` adds one in another style |
| `// ---cut---`                    | Hides the code above it, which is still type-checked                                                |
| `// @filename: a.ts`              | Starts another file, which the next files can import                                                |
| `// @strict: false`               | Sets a `tsconfig.json` option for the block                                                         |
| `// @showEmit`                    | Shows the JavaScript that TypeScript emits, instead of the code                                     |
| `// @showEmittedFile: index.d.ts` | With `@showEmit`, shows another emitted file, like the declarations                                 |

```ts twoslash tab="Output"
// @noErrors
import { addBasePath } from "vuesho/client";

// @log: Adds the site's base path
const href = addBasePath("/guide");
//    ^?
href.toUpperCase();
//   ^^^^^^^^^^^
href.slic;
//       ^|
```

````md tab="Input"
```ts twoslash
// @noErrors
import { addBasePath } from "vuesho/client";

// @log: Adds the site's base path
const href = addBasePath("/guide");
//    ^?
href.toUpperCase();
//   ^^^^^^^^^^^
href.slic;
//       ^|
```
````

See the [Twoslash notation reference](https://twoslash.netlify.app/refs/notations) for every notation.

### Errors

A type error fails the build at its line. `// @errors` lists the error codes to expect and show in the block, and `// @noErrors` hides every error:

```ts twoslash tab="Output"
// @errors: 2322
const count: number = "one";
```

````md tab="Input"
```ts twoslash
// @errors: 2322
const count: number = "one";
```
````

### Reusing Code

To reuse code in a later block on the page:

- `include <name>` after the language saves the block's code.
- `// @include: <name>` inserts it into a later block.
- A `// - <part>` line marks a part, and `// @include: <name>-<part>` inserts only the lines above it.

<Tabs :items="['Output', 'Input']">
<Tab value="Output">

```ts twoslash include setup
const user = { name: "Alice" };
// - user
const admin = { ...user, role: "admin" };
```

```ts twoslash
// @include: setup-user
// ---cut---
user.name;
// ^?
```

</Tab>
<Tab value="Input">

````md
```ts twoslash include setup
const user = { name: "Alice" };
// - user
const admin = { ...user, role: "admin" };
```

```ts twoslash
// @include: setup-user
// ---cut---
user.name;
// ^?
```
````

</Tab>
</Tabs>

## Vue Code Blocks

A `vue` block is type-checked as a single-file component, including its `<template>`, by [`@vue/content-mapper`](/markdown/type-checking), which reads Vue files for TypeScript 7.1. It runs on the project's own TypeScript, so a project with `vue` blocks installs both:

```npm
npm i -D typescript@7.1 @vue/content-mapper@4.0.0-alpha.13
```

`twoslashOptions.vueCompilerOptions` sets the options of `@vue/content-mapper`. A `tsx` or `jsx` block is checked as Vue JSX:

```vue twoslash tab="Output"
<script setup lang="ts">
import { useColorMode } from "vuesho/client";

const { isDark } = useColorMode();
</script>

<template>
  <p v-if="isDark">The page is dark.</p>
</template>
```

````md tab="Input"
```vue twoslash
<script setup lang="ts">
import { useColorMode } from "vuesho/client";

const { isDark } = useColorMode();
</script>

<template>
  <p v-if="isDark">The page is dark.</p>
</template>
```
````

## Options

`twoslashPlugin()` takes these options, like `processHoverInfo`:

<auto-type-table name="TwoslashPluginOptions" type='NonNullable<Parameters<typeof import("@vuesho/twoslash").twoslashPlugin>[0]>' />

### Caching

`twoslashFileCache()` saves each block's types in `node_modules/.vuesho/twoslash`, or in the folder of `dir`, so the next build and `vuesho dev` read them instead of running TypeScript:

```ts title="vuesho.config.ts"
import { twoslashFileCache, twoslashPlugin } from "@vuesho/twoslash";

createSite(docs.toSource()).plugins(
  recommendedPreset(),
  twoslashPlugin({ typesCache: twoslashFileCache() }), // [!code highlight]
);
```

An edit of a block's code runs it again, but an edit of a type it imports or an upgrade of a dependency does not. After either, clear the folder before the next build:

```bash
rm -rf node_modules/.vuesho/twoslash
```

## Custom Popups

To change how the popups open, place your own `TwoslashPopups.vue` in `src/components/content/`. It receives the HTML of the block's popups, and in the code block, the button with the ID `` `${id}-${i}` `` opens popup `i`:

<auto-type-table cwd path="src/props.ts" name="TwoslashPopupsProps" />

This component opens each popup on click, in a [Reka UI](https://reka-ui.com) popover:

```vue title="src/components/content/TwoslashPopups.vue"
<script setup lang="ts">
import { onMounted, shallowRef } from "vue";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from "reka-ui";

const props = defineProps<{ id: string; popups: string[] }>();
const open = shallowRef<{ html: string; trigger: HTMLElement }>();

onMounted(() => {
  props.popups.forEach((html, i) => {
    const trigger = document.getElementById(`${props.id}-${i}`);
    trigger?.addEventListener("click", () => (open.value = { html, trigger })); // [!code highlight]
  });
});
</script>

<template>
  <PopoverRoot :open="!!open" @update:open="(value) => !value && (open = undefined)">
    <PopoverAnchor :reference="open?.trigger" />
    <PopoverPortal>
      <PopoverContent class="fd-twoslash-popover" side="bottom" :side-offset="4">
        <div v-html="open?.html" />
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
```

`fd-twoslash-popover` applies the default style to a popup. For popups that open on hover, use `Popup`, `PopupTrigger` and `PopupContent` from `@vuesho/twoslash/ui`.
