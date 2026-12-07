# Vuesho

Vuesho is a docs framework for Vue, on Vite and Nitro. The API is documented in `apps/docs/content`, how it works is in the code, and this file holds the general requirements. Processes are skills in `.claude/skills`, and a rule that code or files can show is a check of `pnpm lint` or CI, not a line here.

## Scope

- Vuesho ports Fumadocs and Fumapress to Vue: every capability of their packages and docs, and what a site of theirs gets from its framework. Parity is about capabilities, not API forms, and leaving one out needs a strong reason and evidence.
- VitePress is a bar, not a source: Vuesho builds what VitePress builds, with its own systems, and is measured against it on whole real docs sites.

## Design

- **Study before designing.** Learn how Fumadocs, Fumapress and VitePress solve the problem in their current source, then design for Vue from the need. Never clone or transliterate an API, and carry no React mechanism over under a Vue name.
- **The concept that defines a thing owns its machinery,** with its types and errors. Share code only where the concepts are the same.
- **Every feature is built on the plugin system,** and a built-in feature gets nothing a third-party plugin can't have. Without strong evidence, a design is wrong if it adds a second name or mechanism for a concept, a registry or protocol beside the plugin system, a hook with one implementer, options for one feature over a generic API, or a branch on a plugin's name.
- **A concept has one meaning and one name** in code, types, errors and docs. Remove what a change makes redundant. A public name exists only when a site, or a package built on Vuesho, needs it for a documented thing.
- **An API has no hidden state:** what a call uses is passed to it.
- **A site with only its pages works,** and nothing is registered that it didn't list.
- **Mistakes fail early.** Types come from the content and the plugins; a mistake they can't catch fails when the site starts or builds, naming the file and the fix. Nothing fails silently, and a design where the mistake can't happen comes first.
- **Use dependencies as their docs say,** with no private API, and don't redo what they do.
- **Prefer the simplest maintainable design.** Every layer, cache, guard and option has a need you can name, and no result depends on a dependency's internals.
- **A feature costs only the sites that use it:** lazy for what some pages use, an optional peer or entry for what some sites use.

## Code

- **The API goes in the docs, how it works in the code.** A decision never lives only in a note or a chat.
- **Code explains itself.** A comment is only a short doc comment on a public API, or the context of a workaround that really needs it, with its source. Nothing else gets a comment.
- **A change stays inside its task.** Anything else is proposed, not made.
- **What a site writes uses one name per concept:** "color mode" for light and dark, "composable" for `useX()`, "hook" only for a plugin or the router, "slot" only for a Vue slot, and "Vue plugin" for `app.use()`. A public API is named after its use, not its mechanism.
- **Code is organized by feature.** A module sits with what uses it, and a file holds code for one of the build, the server or the app.
- **Code is plain:** one loop where one does, each value computed once, a blank line between logical parts, and a helper only when its name says more than its code.
- **A name says which thing it means.** A function is named with a verb, except a plugin factory, a component or a composable. Avoid grab-bag modules like `utils.ts`.

## Packages

- **A site installs neither Fumadocs nor React, and little else.** A package bundles the parts of Fumadocs it uses, and another dependency only when the site never meets it and it holds no state that must be one instance.
- **An integration that only some sites use is a package of its own,** built on the public entries of `vuesho`. The core names no integration.
- **Dependencies are at the newest version** that pnpm's `minimumReleaseAge` allows, and none is deprecated. Weigh each by its size.
- **Generated files come from the scripts of the repository.** Run the script instead of editing its output.

## Done

- `pnpm check` passes.
- A change that a user notices has a release note (`pnpm tegami`), with one-line bullets about what a user sees, never the mechanism. Until a package's first release, its pending note is edited instead.
- The skills: `review-change` to judge a design and a result, `sync-upstream` to follow Fumadocs and Fumapress, and `port-ui` for a UI of theirs.
