---
title: Linear
description: Publish Linear documents as docs.
---

`@vuesho/linear` publishes [Linear documents](https://linear.app/docs/documents) as pages. The server reads them while the site runs, so an edit in Linear shows without a new build.

## Setup

### Create an API Key [step]

Create a personal API key in Linear's [API settings](https://linear.app/docs/api-and-webhooks) and add it to `.env`:

```ini title=".env"
LINEAR_API_KEY=lin_api_...
```

### Install the Packages [step]

```npm
npm i @vuesho/linear @linear/sdk
```

### Connect the Source [step]

Pass a [filter](https://linear.app/developers/filtering) to publish the documents that match it:

```ts title="vuesho.config.ts"
import { LinearClient } from "@linear/sdk";
import { createLinear, linearPlugin } from "@vuesho/linear";
import { createSite, recommendedPreset } from "vuesho/config";

const linear = createLinear({
  client: new LinearClient({ apiKey: process.env.LINEAR_API_KEY }),
});

export default createSite(
  // [!code highlight:4]
  linear.source({
    // from the project URL: linear.app/acme/project/docs-1a2b3c4d5e6f
    filter: { project: { slugId: { eq: "1a2b3c4d5e6f" } } },
    staleTime: 60_000,
  }),
).plugins(recommendedPreset(), linearPlugin());
```

Sub-documents of a published document are published with it. To publish one document and its sub-documents, filter by its slug ID:

```ts title="vuesho.config.ts"
linear.source({
  // from the document URL: linear.app/acme/document/handbook-9f8e7d6c5b4a
  filter: { slugId: { eq: "9f8e7d6c5b4a" } },
});
```

To serve the documents alongside Markdown in `content/`, give the source a `baseDir`, as in [Multiple Collections](/markdown/collections#multiple-collections):

```ts title="vuesho.config.ts"
createSite({
  docs: docs.toSource(),
  handbook: linear.source({ filter, baseDir: "handbook" }), // [!code highlight]
}).plugins(recommendedPreset(), linearPlugin());
```

## Pages

Each document becomes a page, indexed in search and `llms.txt`. A document with sub-documents becomes a folder, and the sidebar follows the order in Linear.

`page.data` has:

- `title`, and the document's emoji as `icon`
- `linear.slugId`: the slug ID from the document's URL
- `linear.url`: the document's URL on Linear

The page URL comes from the document's title, with its slug ID added when two documents in a folder share a title. For stable URLs that survive renames, use slug IDs:

```ts title="vuesho.config.ts"
export default createSite(
  { handbook: linear.source({ filter }) },
  { slugs: (file) => [file.data.linear.slugId] }, // [!code highlight]
).plugins(recommendedPreset(), linearPlugin());
```

On a site with other sources, return slugs for the Linear pages only, like `file.type === "handbook" ? [file.data.linear.slugId] : undefined`.

### Markdown

Documents render with the Markdown elements of `vuesho/components`. Links to published documents lead to their pages, and mentions show the document's title. Collapsible sections render as [accordions](/markdown/components#accordions).

`markdownItPlugins` adds [markdown-it plugins](/markdown#markdown-it-plugins), and `highlighter` sets the code block highlighter, or `false` for plain code:

```ts title="vuesho.config.ts"
import { katex } from "@mdit/plugin-katex";

const linear = createLinear({
  client: new LinearClient({ apiKey: process.env.LINEAR_API_KEY }),
  markdownItPlugins: [katex], // [!code highlight]
});
```

To use other components, replace the `linear` body in your [theme](/theme#views-and-page-bodies). The body receives the document as a hast tree in `tree`, and `toVNodes()` from `vuesho/ui/hast` renders it with your components. Collapsible sections use the tags `linear-accordions` and `linear-accordion`, which has a `title`.

### Files and Media

Linear shows uploaded files only to workspace members, so `linearPlugin()` serves the files of published documents under `/linear-files`. A server redirects to a signed URL from Linear, and a static build writes the files. `files: { path }` on `createLinear()` changes the route's path.

Mentions of issues, projects and users link to Linear, where only workspace members can open them.

## Refreshing Content

The server re-reads documents once `staleTime` passes, or when a [webhook](https://linear.app/developers/webhooks) calls `revalidateLoader()`, as in [Dynamic Rendering](/dynamic-rendering#refreshing-content). A static build reads the documents once.

## Options

### `createLinear()`

<auto-type-table name="CreateLinearOptions" type='import("@vuesho/linear").CreateLinearOptions' />

### `linear.source()`

<auto-type-table name="LinearSourceOptions" type='import("@vuesho/linear").LinearSourceOptions' />
