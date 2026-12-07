---
title: Introduction
description: A docs site on Vue, from Markdown files.
---

<script>
import { Rocket } from "@lucide/vue";

export const frontmatter = { icon: Rocket };
</script>

Vuesho turns the Markdown files of `content/` into a docs site. This one runs on **Vue**, with [Nitro](https://nitro.build) as its server.

## Features

<Cards>
  <Card title="Markdown" href="/guide/markdown">
    Callouts, tabs, steps and highlighted code.
  </Card>
  <Card title="Plugins" href="/guide/plugins">
    Routes, middleware and head tags from an object with hooks.
  </Card>
</Cards>

## Quick Start

<Steps>
<Step>

### Install the Packages

```npm
npm i vuesho vue
```

```npm
npm i -D vite
```

</Step>
<Step>

### Write a Page

Each Markdown file under `content/` is a page, and the sidebar lists them for you.

<Callout title="No config needed">
`vuesho.config.ts` is optional. Without it, the site uses your content with the defaults.
</Callout>
</Step>
<Step>

### Start the Dev Server

```npm
npx vuesho dev
```

</Step>
</Steps>
