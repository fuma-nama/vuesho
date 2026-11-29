import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test } from "vitest";
import type { ChangelogEntry, Draft, TegamiContext, WorkspacePackage } from "tegami";
import { defaultPageSchema } from "vuesho/content";
import { parseFrontmatter } from "vuesho/markdown";
import { changelogPages } from "../src/tegami";
import { changelogPlugin } from "../src";

// The pages that the plugin of Tegami writes when it applies a draft, and that a collection reads.

const entry = (filename: string, data: Partial<ChangelogEntry>): ChangelogEntry => ({
  id: filename,
  filename,
  packages: new Map(),
  sections: [],
  getRawContent: () => "",
  ...data,
});

async function apply(entries: ChangelogEntry[], versions: Record<string, string | undefined>) {
  const cwd = await mkdtemp(path.join(tmpdir(), "vuesho-changelog-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  const context = {
    cwd,
    graph: {
      getByName: (name: string) =>
        name in versions ? [{ name, version: versions[name] } as WorkspacePackage] : [],
    },
  } as unknown as TegamiContext;
  const draft = { getChangelogs: () => entries } as unknown as Draft;
  const plugin = changelogPages({ dir: "content/changelog" });
  expect(plugin.enforce).toBe("post");
  await plugin.applyDraft!.call(context, draft);
  const dir = path.join(cwd, "content/changelog");
  const files = await readdir(dir).catch(() => []);
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [file, await readFile(path.join(dir, file), "utf8")] as const),
    ),
  );
}

test("each entry is a page with its title, the date of the release and the versions of its packages", async () => {
  const pages = await apply(
    [
      entry("2026-07-09-abc.md", {
        packages: new Map([
          ["vuesho", { type: "patch" }],
          ["@vuesho/blog", { type: "minor" }],
        ]),
        sections: [
          { depth: 3, title: "Fix the hover", content: "\nMatches the design system.\n" },
          { depth: 3, title: "Faster builds", content: "" },
        ],
      }),
      entry("2026-07-10-def.md", {
        subject: 'A "quoted" title: here',
        packages: new Map([["vuesho", { type: "patch" }]]),
        sections: [{ depth: 2, title: "Section", content: "Text." }],
      }),
      // An entry of a package without a version, or that the draft doesn't bump, has no page.
      entry("2026-07-11-ghi.md", {
        packages: new Map([["private", { type: "patch" }]]),
        sections: [{ depth: 3, title: "Private", content: "Text." }],
      }),
      entry("2026-07-12-jkl.md", {
        packages: new Map([["vuesho", { replay: ["x"] }]]),
        sections: [{ depth: 3, title: "Replayed", content: "Text." }],
      }),
    ],
    { vuesho: "1.2.3", "@vuesho/blog": "0.1.0", private: undefined },
  );
  expect(Object.keys(pages).sort()).toEqual(["2026-07-09-abc.md", "2026-07-10-def.md"]);
  const page = pages["2026-07-09-abc.md"]!;
  expect(page.replace(/^date: .+$/m, "date: <date>")).toBe(
    [
      "---",
      'title: "Fix the hover"',
      "date: <date>",
      "packages:",
      '  "vuesho":',
      '    version: "1.2.3"',
      '  "@vuesho/blog":',
      '    version: "0.1.0"',
      "---",
      "",
      "### Fix the hover",
      "",
      "Matches the design system.",
      "",
      "### Faster builds",
      "",
    ].join("\n"),
  );

  // A collection reads the pages with the frontmatter grammar of the site, and the field of the plugin.
  const { data } = parseFrontmatter(pages["2026-07-10-def.md"]!);
  expect(data).toMatchObject({
    title: 'A "quoted" title: here',
    packages: { vuesho: { version: "1.2.3" } },
  });
  expect(await defaultPageSchema["~standard"].validate(data)).toMatchObject({
    value: { title: 'A "quoted" title: here', date: expect.any(Date) },
  });
  const field = changelogPlugin({ source: "changelog" }).frontmatter!.packages!;
  expect(await field["~standard"].validate(data.packages)).toEqual({ value: data.packages });
});

test("a draft without a page to write creates no folder", async () => {
  expect(
    await apply([entry("a.md", { sections: [{ depth: 3, title: "A", content: "" }] })], {}),
  ).toEqual({});
});

test("a package that two providers publish, or that an entry names twice, has one version in the page", async () => {
  const cwd = await mkdtemp(path.join(tmpdir(), "vuesho-changelog-"));
  onTestFinished(() => rm(cwd, { recursive: true, force: true }));
  // `getByName()` gives the package of each provider, like npm and JSR, by its name or its ID.
  const packages = [
    { id: "npm:vuesho", name: "vuesho", version: "1.2.3" },
    { id: "jsr:vuesho", name: "vuesho", version: "1.2.3" },
  ] as WorkspacePackage[];
  const context = {
    cwd,
    graph: {
      getByName: (name: string) => packages.filter((pkg) => pkg.name === name || pkg.id === name),
    },
  } as unknown as TegamiContext;
  const changelog = entry("a.md", {
    packages: new Map([
      ["vuesho", { type: "patch" }],
      ["npm:vuesho", { type: "patch" }],
    ]),
    sections: [{ depth: 3, title: "A", content: "" }],
  });
  const draft = { getChangelogs: () => [changelog] } as unknown as Draft;
  await changelogPages({ dir: "out" }).applyDraft!.call(context, draft);
  const { data } = parseFrontmatter(await readFile(path.join(cwd, "out/a.md"), "utf8"));
  expect(data.packages).toEqual({ vuesho: { version: "1.2.3" } });
});
