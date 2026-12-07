---
name: review-change
description: Judge a design before building it and a change before calling it done in Vuesho, by a lead or an independent reviewer. Use at each stop of a lead, before merging a branch, and when reviewing an agent's output.
---

# Review a Change

Read the code as it stands, not as diffs. The owner: "assuming they're over-complicated and cleanup/rewrite again in a simpler, less buggy way". Each piece is over-complicated and buggy until you judge otherwise, and the first question is whether it's needed at all.

## The Design, Before Building

- **The model first.** Learn what the capability must do, from the docs in `apps/docs/content` and the same capability in Fumadocs, Fumapress and VitePress, at their current source. A design that is wrong at its model is redone, not patched.
- **Against AGENTS.md,** section by section, maintainability first. A design that breaks a rule doesn't go ahead, whatever its numbers.
- **The whole before its parts:** what a site needs, what the whole costs, and which systems make up that cost.

## The Result, Before Calling It Done

- **Simpler:** fewer layers, options, caches, guards and special cases, each with a need you can name. Code that is over-complicated is rewritten, not patched.
- **Nothing designed breaks:** every documented behavior keeps working, and what a site can customize is never less than before. A change of designed behavior is a decision with its reason and a release note.
- **Each configuration:** a site with no config, a custom theme, i18n, a base path, a static output and a server.
- **Each concern:** types, security, accessibility, performance and size.
- **Cost:** a change that costs build speed, memory or page size is measured on full builds of real sites with `scripts/bench` (its `README.md`), never on synthetic content.
- **Checks:** `pnpm check` passes.

A review reports what it found with its evidence, and what goes back to be redone.
