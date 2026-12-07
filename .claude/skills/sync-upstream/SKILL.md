---
name: sync-upstream
description: Sync Vuesho with upstream Fumadocs and Fumapress, their releases, bug fixes and features. Use when asked to sync, follow, port or catch up with Fumadocs or Fumapress, or to bump a bundled package of theirs.
---

# Sync with Fumadocs and Fumapress

`scripts/upstream.json` records, for each repository, the commit that Vuesho follows and which packages of Vuesho port each of its folders. `scripts/upstream.ts` checks the record, and CI runs it. The record is the base of a sync: never infer it from versions or dates.

## 1. List the Work

```bash
node scripts/upstream.ts status
```

It lists the commits since the recorded commit, by upstream folder with the packages of Vuesho that port it, checks out the latest commit in `node_modules/.cache/vuesho-upstream/<repository>` to read, and names any new folder. Read every commit's diff, tests and docs there, and the release posts under `apps/docs/content/blog` of Fumadocs for a major release. Never edit the owner's own checkouts of Fumadocs or Fumapress.

A sync covers every folder up to one commit, the latest of the branch unless asked otherwise.

## 2. Give Each Commit a Verdict

Each commit gets one, with its evidence: a file and line of Vuesho, or a test.

- **Vuesho has it:** the capability already exists, often by Vuesho's own design.
- **Comes with the bump:** the fix is in code that a package of Vuesho bundles, like `fumadocs-core` or `fumadocs-openapi`.
- **Port:** the bug or the capability lives in code that Vuesho ported. Port the fix with a test that fails without it, or build the capability for Vue from its need (AGENTS.md, Design).
- **Doesn't apply:** a mechanism of React, Next.js or another framework, or a migration of theirs that Vuesho never needed, with the reason.

Parity is about capabilities (AGENTS.md, Scope). A capability is never dropped without a strong reason and evidence, and a change of designed behavior is a decision with its reason and a release note. Put the verdicts in the pull request, grouped by package of Vuesho, and judge the plan before building it with the `review-change` skill.

A large sync splits into a few parts by the packages of Vuesho in the listing, whose code doesn't overlap, each with one lead that stops with its verdicts and plan before it builds.

## 3. Build

- **Bundled packages:** pin each at the version it has in the target commit. The check fails while any pin differs.
- **Copied modules:** a module that starts with `// Copied from <sources> of Fumadocs.` follows its sources. With the bump and the new commit in the record, `node scripts/upstream.ts code` prints how each copy differs from its sources at the recorded commit.
- **UI ports:** follow the source file by file, with the `port-ui` skill.
- **A new folder upstream:** port it, as a package of its own when only some sites use it (AGENTS.md, Packages), or add it to `skipped` with the reason.
- **Generated files:** run their scripts, like `scripts/gen-language.ts` after a bump of `@fumadocs/language`.
- **Docs and release notes:** the docs change where a capability or an API changes, and each change that a user notices gets its note under `.tegami/`.

## 4. Record the Sync

Set `commit` of each synced repository in `scripts/upstream.json` to the target commit, then run `pnpm check`, which runs `node scripts/upstream.ts` too. It passes before the sync lands.
