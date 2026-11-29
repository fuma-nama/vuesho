/**
 * The plugin of Tegami that writes the release notes of a monorepo as the pages of a changelog, which `changelogPlugin()`
 * of `@vuesho/changelog` shows. List it in the plugins of `tegami()`.
 *
 * @module
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TegamiPlugin } from "tegami";

export interface ChangelogPagesOptions {
  /** The folder of the pages, from the root of the repository, like `content/changelog`. */
  dir: string;
}

/**
 * Writes each changelog entry of a release as a page of Markdown in `dir`, with the version of each package it bumps,
 * when Tegami applies a draft.
 */
export function changelogPages({ dir }: ChangelogPagesOptions): TegamiPlugin {
  return {
    name: "vuesho:changelog-pages",
    // After the providers bump the versions of the packages, so `pkg.version` is the version of the release.
    enforce: "post",
    async applyDraft(draft) {
      const date = new Date();

      // The page of each entry: its title, the date of the release and the version of each package the entry bumps as
      // frontmatter, then its sections. An entry that bumps no package with a version has none.
      const pages: [file: string, content: string][] = [];
      for (const entry of draft.getChangelogs()) {
        // A package of two providers, like npm and JSR, or that the entry names by its name and its ID, is listed once.
        const versions = new Map<string, string>();
        for (const [name, config] of entry.packages) {
          if (!config.type) continue;
          for (const pkg of this.graph.getByName(name)) {
            if (pkg.version && !versions.has(pkg.name)) versions.set(pkg.name, pkg.version);
          }
        }
        if (versions.size === 0) continue;

        const title = entry.subject ?? entry.sections[0]?.title ?? entry.filename;
        // JSON strings are YAML too, so a title or a name with any character stays as it is.
        const frontmatter = [
          "---",
          `title: ${JSON.stringify(title)}`,
          `date: ${date.toISOString()}`,
          "packages:",
          ...[...versions].flatMap(([name, version]) => [
            `  ${JSON.stringify(name)}:`,
            `    version: ${JSON.stringify(version)}`,
          ]),
          "---",
        ];

        const sections: string[] = [];
        for (const section of entry.sections) {
          sections.push(`${"#".repeat(section.depth)} ${section.title}`);
          if (section.content.trim()) sections.push(section.content.trim());
        }

        pages.push([entry.filename, `${frontmatter.join("\n")}\n\n${sections.join("\n\n")}\n`]);
      }
      if (pages.length === 0) return;

      const folder = path.resolve(this.cwd, dir);
      await mkdir(folder, { recursive: true });
      await Promise.all(
        pages.map(([file, content]) => writeFile(path.join(folder, file), content)),
      );
    },
  };
}
