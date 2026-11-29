---
title: Getting Started
description: Create a docs site, write a page, and build it for production.
---

Vuesho turns your content into a fast, polished documentation site that you extend with plugins. It is built on [Vue](https://vuejs.org), [Vite](https://vite.dev) and [Nitro](https://nitro.build), with the UI of [Fumadocs](https://fumadocs.dev).

## Creating a Site

```npm
npm create vuesho@latest
```

Then follow the prompts.

<Callout title="Compatibility Note">Vuesho requires Node.js 24 or later.</Callout>

To skip the prompts, pass a folder name and `--yes`:

```npm
npm create vuesho@latest my-docs -- --yes
```

The command takes [other options](/cli#create-vuesho) too, like `--search algolia`.

### Project Structure

```files
my-docs
├── content
│   └── index.md
├── vuesho.config.ts
├── AGENTS.md
├── README.md
├── package.json
└── tsconfig.json
```

- `content/` holds the pages. Each Markdown file is a page, like `content/guide.md` at `/guide`.
- `vuesho.config.ts` configures the site.
- `AGENTS.md` points AI agents to the Vuesho docs.

Every file except the pages is optional. To add [components](/markdown/components) that pages use by file name, create `src/components/content/`.

### Config File

`vuesho.config.ts` sets the content source, the plugins and the [site options](/config):

```ts title="vuesho.config.ts"
import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";
import { lucideIconsPlugin } from "vuesho/lucide-icons";
import { ogImagePlugin } from "vuesho/og";

// The Markdown files in `content/`
const docs = defineDocs();

export default createSite(docs.toSource())
  // Search, code tabs, link checks, the sitemap and llms.txt
  .plugins(recommendedPreset(), lucideIconsPlugin(), ogImagePlugin())
  .config({
    site: {
      name: "My Docs",
      // The URL of the deployed site, for the sitemap, the RSS feed and the Open Graph images
      baseUrl: "https://docs.example.com",
    },
  });
```

## Writing a Page

Add a Markdown file to `content/`:

```md title="content/install.md"
---
title: Installation
description: Install Acme in your project.
---

<Callout type="warn">Acme requires Node.js 24 or later.</Callout>

## Installing the Package

Install `acme` with your package manager.
```

The page is served at `/install`, and can use any [Markdown syntax](/markdown).

## Running the Site

A new site has these scripts:

```jsonc title="package.json"
{
  "scripts": {
    "dev": "vuesho dev", // start the dev server
    "build": "vuesho build", // build into `.output`
    "preview": "vuesho preview", // serve the build locally
    "postinstall": "vuesho prepare", // let the editor check pages after install
    "types:check": "vuesho prepare && vue-tsc --noEmit", // type-check the code and the pages
  },
}
```

[Deploying](/deploying) covers static hosts and server platforms.

## Adding Docs to a Project

Run the same command in an existing project:

```npm
npm create vuesho@latest
```

It adds the site to `docs/`, with the scripts `docs:dev`, `docs:build` and `docs:preview`. At the root of a monorepo, the site becomes a new workspace package instead.

## Installing Manually

### Install the Packages [step]

```npm
npm i vuesho vue
npm i -D vite
```

### Add the Scripts [step]

```json title="package.json"
{
  "type": "module",
  "scripts": {
    "dev": "vuesho dev",
    "build": "vuesho build",
    "preview": "vuesho preview"
  }
}
```

### Add a Page [step]

```md title="content/index.md"
---
title: Hello World
---

Welcome to the docs.
```

Run `npm run dev` to start the site.
