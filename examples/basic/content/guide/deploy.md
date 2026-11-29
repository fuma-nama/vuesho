---
title: Deployment
description: Build the site and put it online.
---

`vuesho build` generates every page into `.output/public`, and builds a server for the routes that render on demand.

```npm
npm run build
```

Set the `preset` of Nitro in `nitro.config.ts` to deploy to a platform:

```ts title="nitro.config.ts"
export default { preset: "vercel" };
```
