---
title: Comparisons
description: How Vuesho differs from VitePress, Fumadocs and Mintlify.
---

Vuesho is closest to VitePress, which also builds docs with Vue, and to Fumadocs, whose UI and content model it ports.

## VitePress

[VitePress](https://vitepress.dev) builds a static site from Markdown and Vue, with a default theme. Vuesho builds the same kind of site, and adds:

- **Content sources.** Pages come from local Markdown, a CMS, Notion or an API document. The server can read a source, so edits show without a new build.
- **Rendering on request.** Pages are static by default, and a route that needs a server, like an AI chat, renders on request with [Nitro](https://nitro.build).
- **Plugins for every feature.** Search, the sitemap, `llms.txt`, Open Graph images and API references are plugins, with the same hooks as the plugins you write.
- **Fumadocs UI.** Six layouts, slots for your components, and a CLI that copies any part of the UI into your project.

### Build Performance

Both tools built the English docs from [Fumadocs](https://fumadocs.dev/docs) and [Vitest](https://vitest.dev), with their default themes and the same component stubs. Vuesho builds the Fumadocs docs in about a third of VitePress's time, and the Vitest docs in a little over half:

| Site     | Pages | Vuesho | VitePress |
| -------- | ----- | ------ | --------- |
| Fumadocs | 450   | 4.62 s | 12.64 s   |
| Vitest   | 227   | 3.66 s | 6.63 s    |

The Vitest docs have remote images. Vuesho fetches their sizes during the build, so the page doesn't shift as they load, while VitePress leaves remote images without a size.

Peak memory is lower on the Fumadocs docs, and about the same on the Vitest docs:

| Site     | Vuesho  | VitePress |
| -------- | ------- | --------- |
| Fumadocs | 1.72 GB | 2.67 GB   |
| Vitest   | 1.52 GB | 1.52 GB   |

Vuesho's pages are larger on first load, since Fumadocs UI ships more components than VitePress's default theme. Median gzip size of a first page load:

| Site and tool       | HTML    | JS and data | CSS     | Total    |
| ------------------- | ------- | ----------- | ------- | -------- |
| Fumadocs, Vuesho    | 11.8 KB | 125.0 KB    | 18.5 KB | 155.0 KB |
| Fumadocs, VitePress | 5.6 KB  | 73.0 KB     | 18.5 KB | 97.5 KB  |
| Vitest, Vuesho      | 10.3 KB | 115.2 KB    | 18.5 KB | 145.0 KB |
| Vitest, VitePress   | 5.8 KB  | 81.0 KB     | 19.4 KB | 106.2 KB |

The build output is larger too:

| Site     | Vuesho | VitePress |
| -------- | ------ | --------- |
| Fumadocs | 106 MB | 76 MB     |
| Vitest   | 71 MB  | 51 MB     |

<Accordions>
<Accordion title="How the numbers were measured">

The scripts are in [`scripts/bench`](https://github.com/fuma-nama/vuesho/tree/dev/scripts/bench). Two scripts ported the content: the Fumadocs docs from MDX to Vuesho, and the Vitest docs from VitePress. Both tools ran untuned, with built-in local search, a static build and link checks. Each number is the median of 5 builds after a warm-up, run with:

- an Apple M5 Max with no other load
- Node.js 24 and VitePress `2.0.0-alpha.21`
- November 30, 2026

</Accordion>
</Accordions>

To move a VitePress site, follow [Migrating from VitePress](/migrating/vitepress).

## Fumadocs and Fumapress

Vuesho is [Fumadocs](https://fumadocs.dev) for Vue. It ports Fumadocs UI component by component, and follows the model of Fumapress, the framework built on Fumadocs: content sources, a site config, and plugins with routes and views.

To move a Fumadocs site, replace React with Vue, and MDX with Markdown that uses Vue syntax, as [Migrating from Fumadocs](/migrating/fumadocs) shows.

## Mintlify

[Mintlify](https://mintlify.com) is a hosted service that builds your site from a `docs.json` and MDX pages. Vuesho is a framework in your repository, where every part of the site is your code, and it deploys to any host. [`@vuesho/mintlify`](/migrating/mintlify) runs an existing Mintlify project on Vuesho.
