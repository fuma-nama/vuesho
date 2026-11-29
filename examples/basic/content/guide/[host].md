---
title: Deploy to a Host
staticParams:
  - host: vercel
  - host: netlify
---

<script>
const names = { vercel: "Vercel", netlify: "Netlify" };

/** @param {{ host: keyof typeof names }} params */
export const frontmatter = ({ host }) => ({
  title: `Deploy to ${names[host]}`,
  description: `Put the site online on ${names[host]}.`,
});
</script>

This page is one file, `content/guide/[host].md`, with a page for each host its frontmatter lists.

Set the `preset` of Nitro to <code>{{ host }}</code> in `nitro.config.ts`, then build:

```npm
npm run build
```

<template v-if="host === 'netlify'">

Netlify reads the build settings from `netlify.toml` at the root of the project.

</template>
