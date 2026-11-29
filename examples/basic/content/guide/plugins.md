---
title: Plugins
description: Add routes, middleware and head tags.
---

A plugin is an object with hooks. `this` in a hook is the context of your site.

```ts title="vuesho.config.ts"
createSite(docs.toSource()).plugins({
  name: "site:pages",
  routes({ createApi }) {
    createApi({
      path: "/api/pages",
      GET: () => Response.json(this.getPages().map((page) => page.url)),
    });
  },
});
```

## Built-in Plugins

The recommended preset, which this site lists in `vuesho.config.ts`, serves these files:

- `/sitemap.xml`
- `/robots.txt`
- `/rss.xml`
- `/llms.txt`
