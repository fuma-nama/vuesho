# Benchmark against VitePress

These scripts measure what the Scope of `AGENTS.md` asks of Vuesho: a full build of a whole real docs site in at most half the time of `vitepress build`, with less peak memory. Two sites are built by both tools:

- the English pages of the Fumadocs docs, ported from MDX to the Markdown of each tool by `port-fumadocs.ts`;
- the Vitest docs, ported from VitePress to Vuesho by `port-vitest.ts`, and built as they are by VitePress with its default theme.

Both tools get the same components for each site, written by its port, and their default theme.

## What the Ports Change

`port-fumadocs.ts` writes `fumadocs-vuesho` and `fumadocs-vitepress`:

- It converts the MDX syntax tree of each page and keeps the source between its nodes, so the text stays as written.
- The pages of `(framework)/[framework]` are written once per framework, at `(framework)/<framework>/…`, as the Fumadocs site renders them: `<show when>` and `props.framework` are evaluated, and a link to a page of `[framework]` stays in the same framework.
- Both sites leave out the icons of pages and the Twoslash of code blocks, which need a plugin in either tool.
- For VitePress, a Callout is a container, code blocks with a `tab` and `npm` blocks are code groups, a run of `[step]` headings is `<Steps>`, and a link to the page of an `index` file ends with a slash.

`port-vitest.ts` writes `vitest-vuesho` and `vitest-vitepress`:

- The VitePress site keeps the pages as they are, with the sidebar, the nav, the local search, the tabs plugin and the extra languages of the original config. It leaves out the theme of Vite+, Twoslash, the PWA, llms.txt, the group icons and the dates from git.
- The Vuesho port is mechanical: `::: tip|info|warning|danger` is a `<Callout>`, `::: details` an `<Accordion>`, `::: code-group` code blocks with a `tab`, `:::tabs` with `== x` a `<Tabs>`, `{#id}` is `[#id]`, `<!--@include: x-->` and `<<< file` are `<include>`, and the `[title]` of a code block is `title="…"`.
- The H1 is the `title` of the frontmatter, the layouts `home` and `page` are the home layout, a link to a Markdown file is the URL of its page, and the components of `.vitepress` are in `src/components/content/`.
- Headings get the ids that VitePress gives them, through a `slug` module, since the links of the pages name them.

## Sources

- A checkout of [Fumadocs](https://github.com/fuma-nama/fumadocs). The port reads `apps/docs/content/docs`, `apps/docs/public` and `apps/docs/lib/framework.ts`.
- A checkout of [Vitest](https://github.com/vitest-dev/vitest) with `pnpm install` run at its root. The port reads `docs`, and both sites of VitePress build with the VitePress of `docs/node_modules`, the version the Vitest docs pin.

## Running

Run it with Node 24, on a quiet machine, from the root of this repository:

```sh
pnpm --filter vuesho build
node scripts/bench/port-fumadocs.ts --fumadocs ../fumadocs --vitepress ../vitest/docs/node_modules --out ../bench-sites
node scripts/bench/port-vitest.ts --vitest ../vitest --out ../bench-sites
node scripts/bench/run.ts --sites ../bench-sites
```

The ports write the four sites into the folder of `--out`, outside the repository. Their `vuesho` is a link to `packages/vuesho`, so a site builds with the package as it is built.

`run.ts` builds one site at a time, and the runs of the two tools on a site alternate: each builds once to warm the caches of the system, and that run is discarded, then `--runs` rounds, 5 by default, build each tool once. Before each run it waits until the other processes of the machine use at most `--max-busy` cores, 6 by default, and a run during which they used more is recorded as contended and redone, up to `--retries` times. Each run is a line of `results.jsonl` in the folder of the sites, and the runner ends with the medians of the runs that weren't contended and the verdict of each site. `--label` names the runs, to compare a change with the runs before it, `--only` takes a list of sites, and `--summary` prints the medians of a label again.
