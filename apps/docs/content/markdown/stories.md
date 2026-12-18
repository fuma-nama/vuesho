---
title: Stories
description: Live previews of Vue components.
---

`@vuesho/story` adds a live preview of a Vue component to a page, with controls generated from its prop and slot types. Change a control below:

<auto-story
  path="vuesho/ui/components/callout"
  name="Callout"
  display-name="Callout"
  :args="[
    { variant: 'Default', initial: { title: 'This is a Callout', '#default': 'It holds a short note.' } },
    {
      variant: 'Warning',
      initial: { title: 'This is a Callout', '#default': 'It holds a warning.' },
      fixed: { type: 'warn' },
    },
  ]"
/>

## Setup

### Install the Packages [step]

```npm
npm i @vuesho/story
```

The controls come from the props of a component, which TypeScript reads through the content mapper that `tsconfig.json` lists for `.vue` files, as the [type check](/markdown/type-checking) does.

### Add the Plugin [step]

```ts title="vuesho.config.ts"
import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { storyPlugin } from "@vuesho/story"; // [!code ++]

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(
  recommendedPreset(),
  storyPlugin(), // [!code ++]
);
```

## Writing Stories

`<auto-story>` previews the component at `path`:

```md title="content/button.md"
<auto-story path="../src/components/Button.vue" display-name="Button" />
```

<auto-type-table cwd path="src/props.ts" name="AutoStoryProps" />

The panel has a control for each prop and each slot, where a slot's control has a `#` prefix, like `#default`. A prop whose type has no control, like a function, keeps its default.

Write `path` and `name` as plain attributes, since a bound one, like `:path`, makes the page fail to compile.

### Arguments

`:args` sets the initial values of the props and slots:

```md
<auto-story
  path="../src/components/Button.vue"
  :args="{ initial: { size: 'lg', disabled: true, '#default': 'Save' } }"
/>
```

<auto-type-table name="StoryArgs" type='Exclude<NonNullable<InstanceType<typeof import("@vuesho/story/client").Story>["$props"]["args"]>, unknown[]>' />

A key that isn't a prop or a slot, or a value of the wrong type, makes the page fail to render, and the error lists the props and slots. `:args` also accepts `class`, `style` and attributes for the component's root element, like `id`.

### Variants

A list in `:args` sets variants for the reader to pick from. The props in `fixed` keep their value, and their controls are hidden:

```md
<auto-story
  path="../src/components/Button.vue"
  :args="[
    { variant: 'Primary', initial: { '#default': 'Save' } },
    {
      variant: 'Danger',
      description: 'For destructive actions',
      initial: { '#default': 'Delete' },
      fixed: { tone: 'danger' },
    },
  ]"
/>
```

### Controls

`controls.transform` changes the generated controls, and `controls.node` replaces them. To show no controls, set `controls.node` to `{ type: 'object', properties: [] }`. `@vuesho/story/type-tree` exports the control types:

```md title="content/graph.md"
<script setup lang="ts">
import type { ObjectNode } from "@vuesho/story/type-tree";

// Remove the control of the `data` prop
const transform = (node: ObjectNode) => ({
  ...node,
  properties: node.properties.filter((property) => property.name !== "data"), // [!code highlight]
});
</script>

<auto-story path="../src/components/Graph.vue" :args="{ controls: { transform } }" />
```

## Rendering in a Frame

`:frame` renders a full-screen component, like a layout, in a scaled iframe. The iframe loads once the page is idle, and has a button to show it full screen:

```md title="content/shell.md"
<script setup lang="ts">
import Window from "../src/components/Window.vue";
</script>

<auto-story
  path="../src/components/AppShell.lazy.ts"
  :frame="{ src: '/story/app-shell', width: 1280, height: 800, Container: Window }"
/>
```

<auto-type-table name="StoryFrameOptions" type='import("@vuesho/story/ui/provider").StoryFrameOptions' />

`src` is the path of a [custom page](/custom-pages), without the base path. The page renders the component in `StoryFrame`:

```vue title="src/pages/story/app-shell.vue"
<script setup lang="ts">
import { StoryFrame } from "@vuesho/story/ui/client/frame";
import AppShell from "../../components/AppShell.vue";
</script>

<template>
  <StoryFrame :Component="AppShell" />
</template>
```

Point `path` to an async component, so the docs page doesn't bundle it and only the iframe loads it. The arguments reach the iframe as JSON, so their values must be serializable:

```ts title="src/components/AppShell.lazy.ts"
import { defineAsyncComponent } from "vue";

export default defineAsyncComponent(() => import("./AppShell.vue"));
```

## Reusing Stories

To use a story on several pages, put it in an [included](/markdown#includes) file. Its `path` is relative to that file:

```md title="content/_button-story.md"
<auto-story path="../src/components/Button.vue" :args="{ initial: { '#default': 'Save' } }" />
```

```md title="content/button.md"
<include>./_button-story.md</include>
```

In a [custom page](/custom-pages), or anywhere outside Markdown, `defineStory()` creates the story as a component. It takes the component and the options of `<auto-story>`:

```ts title="src/components/button-story.ts"
import { defineStory } from "@vuesho/story/client";
// `storyPlugin()` reads the props from the imported component's types.
import Button from "./Button.vue";

export const ButtonStory = defineStory(Button, {
  displayName: "Button",
  args: { initial: { "#default": "Save" } },
});
```

## Customizing the Panel

Copy the panel's source into your project with [`vuesho add`](/cli#vuesho-add):

```npm
npx vuesho add client/with-control --from @vuesho/story
```

Then write a component that renders `Story` with your copy of the panel in its default slot, and place it as `Story.ts` in `src/components/content/`:

```ts title="src/components/content/Story.ts"
import { Story } from "@vuesho/story/client";
import type { WithControlProps } from "@vuesho/story/ui/provider";
import { h, type FunctionalComponent } from "vue";
import { WithControl } from "../../ui/@vuesho/story/client/with-control";

type StoryProps = InstanceType<typeof Story>["$props"];

const MyStory: FunctionalComponent<StoryProps> = (props) =>
  h(Story, props, { default: (panel: WithControlProps) => h(WithControl, panel) });

export default MyStory;
```

In your panel, read the story with the composables from `@vuesho/story/ui/provider`:

- `useStoryArgs()` returns the current values of the props and slots.
- `useStory()` returns the variants and the selected one.

## Options

<auto-type-table name="StoryPluginOptions" type='NonNullable<Parameters<typeof import("@vuesho/story").storyPlugin>[0]>' />

In a project created by `create-vue`, `tsconfig.json` only references other configs, so point `tsconfigPath` to the one for your components. When a component's imports don't resolve, the build fails and names the file:

```ts title="vuesho.config.ts"
storyPlugin({ tsconfigPath: "tsconfig.app.json" });
```

## Translations

The panel supports [language packs](/i18n#language-packs) and follows the page's [language](/i18n). Replace a label or add a language with `ui.translations`:

```ts title="vuesho.config.ts"
createSite(docs.toSource()).config({
  ui: {
    translations: { "Props(story controls)": "Properties" },
  },
});
```
