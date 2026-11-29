import { expect, test, vi } from "vitest";
import type { Item, Root } from "vuesho/page-tree";
import type { MintlifyDocsJson, MintlifyNavigation } from "../src/docs-json";
import { createMintlifyI18n } from "../src/i18n";
import {
  buildPageTree,
  createPageIndex,
  isNavigable,
  collectNavigablePages,
} from "../src/navigation";

const page = (ref: string, name = ref): Item => ({
  $id: ref,
  type: "page",
  url: `/${ref}`,
  name,
  $ref: ref,
});
const root: Root = {
  name: "Docs",
  children: [
    page("getting-started.md", "Getting Started"),
    page("guides/setup.md", "Setup Guide"),
    page("v2/overview.md", "Overview v2"),
    page("cn/getting-started.md", "Getting Started (CN)"),
  ],
};
/** The tree of the navigation in a language of the site, or else in the default language of the navigation. */
function build(navigation: MintlifyNavigation, language?: string) {
  const docs = { name: "Docs", colors: { primary: "#000000" }, navigation } as MintlifyDocsJson;
  return buildPageTree(navigation, createPageIndex(root), {
    docsDir: "",
    language: createMintlifyI18n(docs, {}).languageOf(language),
  });
}

test("a path of the navigation is the path of a page, and a URL an external link", () => {
  expect(build({ pages: ["getting-started", "/guides/setup.mdx"] })).toMatchObject([
    { name: "Getting Started" },
    { name: "Setup Guide" },
  ]);
  expect(build({ pages: ["https://example.com/docs"] })).toEqual([
    expect.objectContaining({ type: "page", url: "https://example.com/docs", external: true }),
  ]);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  expect(build({ pages: ["missing"] })).toEqual([]);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('"missing"'));
  warn.mockRestore();
});

test("a group is a folder, open with `expanded`, and a hidden group is left out", () => {
  const tree = build({
    groups: [
      {
        group: "Guides",
        expanded: true,
        icon: "book",
        root: "getting-started",
        pages: ["guides/setup"],
      },
      { group: "Hidden", hidden: true, pages: ["getting-started"] },
    ],
  });
  expect(tree).toHaveLength(1);
  expect(tree[0]).toMatchObject({
    type: "folder",
    name: "Guides",
    defaultOpen: true,
    index: { name: "Getting Started" },
    children: [{ name: "Setup Guide" }],
  });
  expect(tree[0]?.type === "folder" && tree[0].icon).toBeTruthy();
});

test("a version is a root folder, and a language shows its own navigation", () => {
  expect(
    build({ versions: [{ version: "v2", default: true, pages: ["v2/overview"] }] }),
  ).toMatchObject([
    {
      type: "folder",
      name: "v2",
      root: true,
      defaultOpen: true,
      children: [{ name: "Overview v2" }],
    },
  ]);
  const languages: MintlifyNavigation = {
    languages: [
      { language: "en", default: true, pages: ["getting-started"] },
      { language: "cn", pages: ["cn/getting-started"] },
    ],
  };
  expect(build(languages, "cn")).toMatchObject([{ name: "Getting Started (CN)" }]);
  // Another language gets the navigation of the default one.
  expect(build(languages, "fr")).toMatchObject([{ name: "Getting Started" }]);
});

test("the navigable pages are the pages of every part of the navigation, without the links", () => {
  expect(
    collectNavigablePages({
      pages: ["index", "https://example.com"],
      tabs: [
        {
          tab: "Guides",
          groups: [{ group: "Setup", root: "setup/index", pages: ["setup/install"] }],
        },
      ],
      languages: [{ language: "en", pages: ["en/home"] }],
      versions: [{ version: "v2", pages: ["v2/changes"] }],
    }),
  ).toEqual(new Set(["index", "setup/index", "setup/install", "en/home", "v2/changes"]));
});

test("a page is navigable when the navigation lists it, also under the prefix of a language or a version", () => {
  const navigable = new Set(["guides/setup"]);
  const pageOf = (path: string) => ({
    slugs: path.split("/"),
    url: `/${path}`,
    path: `${path}.md`,
  });
  expect(isNavigable(navigable, pageOf("guides/setup"))).toBe(true);
  expect(isNavigable(navigable, pageOf("zh/guides/setup"))).toBe(true);
  expect(isNavigable(navigable, pageOf("other"))).toBe(false);
  expect(isNavigable(navigable, { slugs: [], url: "/", path: "index.md" })).toBe(true);
});

test("`global.languages` chooses the navigation, and a language with `href` keeps that of the root", () => {
  const navigation = {
    pages: ["getting-started"],
    global: {
      languages: [
        { language: "en", default: true, pages: ["guides/setup"] },
        { language: "cn", pages: ["cn/getting-started"] },
        { language: "fr", href: "https://fr.example.com" },
      ],
    },
  };
  expect(build(navigation, "cn")).toMatchObject([{ name: "Getting Started (CN)" }]);
  expect(build(navigation)).toMatchObject([{ name: "Setup Guide" }]);
  expect(build(navigation, "fr")).toMatchObject([{ name: "Getting Started" }]);
});

test("the sections of `global` lead the root and every version, and an unknown page warns once", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const global = {
    anchors: [{ anchor: "Guides", pages: ["guides/setup", "missing"] }],
    tabs: [{ tab: "Blog", href: "https://example.com/blog" }],
  };
  expect(build({ global, pages: ["getting-started"] })).toMatchObject([
    { type: "page", name: "Blog", external: true },
    { type: "folder", name: "Guides", children: [{ name: "Setup Guide" }] },
    { name: "Getting Started" },
  ]);
  warn.mockClear();
  const versions = build({
    global,
    versions: [
      { version: "v1", pages: ["getting-started"] },
      { version: "v2", pages: ["v2/overview"] },
    ],
  });
  expect(versions).toMatchObject([
    { name: "v1", children: [{ name: "Blog" }, { name: "Guides" }, { name: "Getting Started" }] },
    { name: "v2", children: [{ name: "Blog" }, { name: "Guides" }, { name: "Overview v2" }] },
  ]);
  // Each version has nodes of its own.
  expect(versions[0]!.type === "folder" && versions[0]!.children[1]).not.toBe(
    versions[1]!.type === "folder" && versions[1]!.children[1],
  );
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
});
