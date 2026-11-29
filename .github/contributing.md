# Contributing

Vuesho is a pnpm workspace with Turborepo, and its release notes are written with [Tegami](https://tegami.fuma-nama.dev). The rules for changing Vuesho are in [`AGENTS.md`](../AGENTS.md): read them before you design a change.

Open an issue before you start on a new feature, so it can be discussed first.

## Setup

You need Node.js 24 and pnpm, at the version that `packageManager` in `package.json` names.

```sh
git clone https://github.com/fuma-nama/vuesho.git
cd vuesho
pnpm install
pnpm build
```

- `packages/` holds the packages, `apps/docs` the documentation site, and `examples/basic` an example site.
- To work on a package, run its build in watch mode with `pnpm --filter <package> dev`.
- To run the docs, build the packages, then run `pnpm --filter docs dev`.

## Checks

Run these at the root before you open a pull request against the `dev` branch:

```sh
pnpm build
pnpm test
pnpm types:check
pnpm lint
pnpm lint:format
```

`pnpm format` formats the code. Then run `pnpm --filter example-basic dev` and open a page of the example site.

## Release Notes

A change that users notice needs a release note in `.tegami/`. Run `pnpm tegami` to write one.
