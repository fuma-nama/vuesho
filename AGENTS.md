# Vuesho

Vuesho is a docs framework for Vue, on Vite and Nitro. This file holds the rules for working on it: the API is documented in `apps/docs/content`, and how it works is in the code.

## Scope

- Vuesho ports Fumadocs and Fumapress to Vue. It covers every capability of their packages and docs, and what a site of theirs gets from its framework, like image optimization from Next.js.
- A capability of the source is built, never dropped or documented as a limit. Leaving one out needs a strong reason and evidence.
- Parity is about capabilities, not syntax or API forms. A parity check goes through every package and docs page of the source, with a verdict on each.
- VitePress is a bar, not a source: a site that VitePress builds, Vuesho builds with its own systems. Speed and memory are measured against VitePress on whole real docs sites, never on synthetic content.

## Designing a Change

- **Study before designing.** Read how Fumadocs, Fumapress and VitePress solve the problem in their current source, and learn which capability the feature stands on. Then design for Vue from the need. Never clone an API, and never design from memory of one.
- **The concept that defines a thing owns its machinery,** with its types and errors. A content source owns its format and its compiler; the core gives building blocks that fit, not a second copy of a package's work. Share code only where the concepts are the same, and never break a correct relationship to remove duplicate lines.
- **Every feature is built on the plugin system.** A built-in feature gets nothing a third-party plugin can't have. When the plugin system can't express a need, design that need as a generic part of it first. Without strong evidence, a design is wrong if it has:
  - a second name or a second mechanism for an existing concept;
  - a type, a registry or a protocol of its own beside the plugin system;
  - a hook with one implementer, or options for one feature over a generic API;
  - a branch on the name of a plugin, or a file convention for one case.
- **A concept has one meaning and one name** in code, types, errors and docs. When a change makes a concept redundant, remove it in the same change. A new concept takes the term that developers and the codebase already use.
- **A public name exists only when a site, or a package built on Vuesho, can't do a documented thing without it.** That one of our own packages imports it is no reason on its own.
- **An API has no hidden state.** What a call uses is passed to it: no implicit `this`, hidden global or hook that wires itself, and no option whose presence silently switches the behavior.
- **A site with only its pages works.** Every other file is optional, and nothing is registered that the site didn't list.
- **Types come from the content and the plugins.** A mistake that types can't catch fails when the site starts or builds, naming the file and the fix. Nothing fails silently, and no bug is documented as a caveat. A design where the mistake can't happen comes before a check.
- **Use Vue, Vite, Nitro, markdown-it and the other dependencies as their docs say.** Don't wrap or redo what they do, use no API they mark private, and check a failure against their documented use before calling it their bug.
- **Adapt an API of the source for Vue rather than transliterate it,** and carry no React mechanism over under its Vue name.
- **Prefer the simplest maintainable design.** Every layer, cache, guard, wrapper and option has a need you can name. Code reads plainly, never squeezed inline to save lines. A result that depends on a dependency's internals is a hack; when the maintainable design costs speed or size, measure both on a full build.
- **A feature costs only the sites that use it.** What only some pages use loads lazily, and what only some sites use is an optional peer or a separate entry. Weigh each dependency by what it adds to `node_modules` and to a page.
- **Judge the design before building it, and the result before calling it done,** with no config, a custom theme, i18n, a base path, a static output and a server, for types, security, accessibility, performance and size.

## Writing It

- **The API goes in the docs, how it works in the code, and the rules for working on the project in this file.** A decision never lives only in a note or a chat.
- **A comment says only what the code can't,** like the reason for a workaround or a limit of a dependency, with its source. It never records history. A public option or type has a short doc comment.
- **A change stays inside its task.** A public name, a concept or a behavior the task didn't ask for is proposed, not made.
- **What a site writes uses one name per concept:** "color mode" for light and dark (the theme is the theme module), "composable" for `useX()`, "hook" only for a hook of a plugin or the router, "slot" only for a Vue slot, and "Vue plugin" for one of `app.use()`. A public API is named after its use, not its mechanism.
- **Code is TypeScript,** scripts included, which Node 24 runs by stripping types. The `src/` of a package is organized by feature, a module sits with what uses it or at the lowest level its users share, and a file holds code for one of the build, the server or the app.
- **Code is plain.** One loop where one loop does, each value computed once, and no chain that builds an array only to walk it again. A body of more than one line has braces, a blank line separates the logical parts of a function, and a helper exists only when its name says more than its code.
- **A name says which thing it means.** A function is named with a verb, like `getX`, `readX` or `isX`, except a plugin factory, a component or a composable, and no file is a grab bag like `utils.ts`.
- **Code runs on the server too:** browser APIs only in `onMounted` and event handlers, and no side effect at the top level of a module.

## Packages

- **A site installs neither Fumadocs nor React, and little else.** A package bundles the parts of Fumadocs it uses, with shims for React, and solves a problem of using them in Vuesho. It bundles another dependency only when the site never meets it and it holds no state that must be one instance.
- **An integration that only some sites use is a package of its own,** built on the public entries of `vuesho`, with `vuesho` as a peer. The core names no integration.
- **Dependencies are at the newest version that pnpm's `minimumReleaseAge` allows,** and none is deprecated.
- **Generated files,** like stylesheets, icons and language packs, come from the scripts of the repository. Run the script instead of editing its output.

## UI Ports

A package that ports the UI of Fumadocs or Fumapress is an honest mirror of its source, so changes of the source can be followed file by file. Each one names its source in the comment of its UI module.

- **The DOM, classes, attributes, texts, behavior and look are those of the source.** Don't restyle, rename, reorder, simplify or add features, and keep every branch. A problem of the source is fixed upstream first, then followed.
- **Paths mirror the source.** A source module that exports components becomes a folder with one `.vue` file per component and an `index.ts`, and another module stays a script. A module imports another by its folder or script, never a file inside a folder.
- **React maps to Vue by fixed rules:** a Base UI primitive becomes a Reka UI one, `children` is the default slot, a prop that takes a node is a slot, `onXChange` is `v-model:x`, a hook is a composable that returns refs, and a context is an object of refs provided under `Symbol.for("fd-<name>")`. Suspense becomes a ref that fills, on the server with `onServerPrefetch()`, never `<Suspense>`.
- **Use `v-html` only where the source has `dangerouslySetInnerHTML`,** and keep class strings in `<script setup>` or a static `class`.
- **What is mirrored is the UI, not the React API.** Deprecated modules, React providers and contexts, and the parts that Vuesho's own systems replace are not ported, and neither are hooks and types that exist only for React's render model, like subscriptions, selectors, dependency lists and the deprecated `useDocsSearch` path.

## Checks

- Use Node 24. Run `pnpm build`, `pnpm test`, `pnpm types:check`, `pnpm lint` and `pnpm lint:format` at the root, then start `vuesho dev` on `examples/basic` and request a page.
- Never run `git stash`, since the worktrees share one stash. A test writes its files under the system's temporary folder, and one that runs git clears the `GIT_*` variables.

## Release Notes

A change that a user notices adds a note under `.tegami/`, in [Tegami's format](https://tegami.fuma-nama.dev/changelog), named `YYYY-MM-DD-{hash}.md`: the packages in the frontmatter, a heading per change, and one-line bullets about what a user sees, never the mechanism. Until a package's first release, edit its pending note instead. Never edit the publish lock or a `CHANGELOG.md`.
