---
title: Markdown
description: The syntax your pages can use.
---

## Callouts

<Callout>
A note for the reader.
</Callout>

<Callout type="warn" title="Careful">
This can't be undone.
</Callout>

## Code Blocks

```ts title="hello.ts"
export function hello(name: string) {
  return `Hello, ${name}!`; // [!code highlight]
}
```

### Tabs

```ts tab="TypeScript"
const value: number = 1;
```

```js tab="JavaScript"
const value = 1;
```

## Tables

| Syntax     | Result   |
| ---------- | -------- |
| `**bold**` | **bold** |
| `*italic*` | _italic_ |

## Components

Components are available by name:

<Tabs :items="['Vue', 'React']">
  <Tab value="Vue">Vuesho renders this page.</Tab>
  <Tab value="React">Fumapress on Waku and Astro use React.</Tab>
</Tabs>

An image that zooms on click:

<ImageZoom src="/diagram.svg" alt="Markdown files become static pages" width="640" height="200" />

An image file next to the page, which the build includes:

![The steps of a build](./build-steps.svg)

<Accordions>
  <Accordion title="Is this component loaded on every page?">
    No. Components only some pages use, like this one, are loaded by the pages that render them.
  </Accordion>
</Accordions>

The site adds its own in `src/components/content/`, like this <Badge text="new" /> badge.

## Includes

A file starting with `_` is not a page: another page includes it, with values for its props, and it renders with the same components.

<include page="Markdown">./_included.md</include>
