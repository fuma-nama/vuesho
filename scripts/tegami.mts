import { tegami } from "tegami";
import { runCli } from "tegami/cli";
import { github } from "tegami/plugins/github";
import { changelogPages } from "@vuesho/changelog/tegami";

const paper = tegami({
  plugins: [
    github({
      repo: "fuma-nama/vuesho",
      versionPr: {
        base: "dev",
      },
    }),
    // The release notes as the pages of the changelog of the docs.
    changelogPages({ dir: "apps/docs/content/changelog" }),
  ],
  npm: {
    // `pnpm tegami npm pretrust` links new packages to the release workflow, for trusted publishing.
    trustedPublish: {
      provider: "github",
      workflow: "release.yml",
    },
    // Tegami bumps a dependent a major when a version of a package it peers on leaves its range, which would take the
    // packages that peer on `vuesho` with `workspace:^` from 0.0.0 to 1.0.0 when `vuesho` goes to 0.1.0. A breaking
    // bump of a 0.x package is a minor in semver, so a dependent below 1.0.0 gets one. The other kinds of dependencies
    // keep the default of Tegami.
    bumpDep({ kind, dependent }) {
      switch (kind) {
        case "dependencies":
        case "optionalDependencies":
          return "patch";
        case "devDependencies":
          return false;
        case "peerDependencies":
          return Number.parseInt(dependent.version ?? "0", 10) < 1 ? "minor" : "major";
      }
    },
  },
  // `create-vuesho` writes the versions of the private `create-vuesho-versions`, which depends on the packages of Vuesho
  // that a new site lists, so a release of one of them releases the command, as in Fumapress.
  groups: {
    create: {
      syncBump: true,
      syncGitTag: true,
    },
  },
  packages: ({ name }) =>
    name === "create-vuesho" || name === "create-vuesho-versions" ? { group: "create" } : undefined,
});

await runCli(paper);
