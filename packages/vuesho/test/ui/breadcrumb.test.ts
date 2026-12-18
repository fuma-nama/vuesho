import { expect, test } from "vitest";
import { findPath, type Node, type Root } from "vuesho/page-tree";
import { getBreadcrumbItems, searchPath } from "../../src/ui/breadcrumb";

const tree: Root = {
  name: "Hello World",
  children: [
    { type: "page", name: "Introduction", url: "/" },
    { type: "page", name: "Hello World", url: "/docs" },
    {
      type: "folder",
      name: "Hello World",
      index: { type: "page", name: "World", url: "/docs/folder" },
      children: [],
    },
  ],
};

const treeWithRoot: Root = {
  name: "Site",
  children: [
    {
      type: "folder",
      name: "Docs",
      root: true,
      index: { type: "page", name: "Introduction", url: "/docs" },
      children: [
        {
          type: "folder",
          name: "Guides",
          index: { type: "page", name: "Guides", url: "/docs/guides" },
          children: [
            { type: "page", name: "Getting Started", url: "/docs/guides/getting-started" },
          ],
        },
      ],
    },
  ],
};

test("the breadcrumb of a page lists the folders above it, by their index pages, from the root folder", () => {
  expect(getBreadcrumbItems("/docs/folder", tree, { includePage: true })).toStrictEqual([
    { name: "World", url: "/docs/folder" },
  ]);
  expect(getBreadcrumbItems("/invalid", tree)).toStrictEqual([]);

  const page = "/docs/guides/getting-started";
  const guides = { name: "Guides", url: "/docs/guides" };
  const gettingStarted = { name: "Getting Started", url: page };
  expect(
    getBreadcrumbItems(page, treeWithRoot, { includeRoot: true, includePage: true }),
  ).toStrictEqual([{ name: "Docs", url: "/docs" }, guides, gettingStarted]);
  expect(getBreadcrumbItems(page, treeWithRoot, { includePage: true })).toStrictEqual([
    guides,
    gettingStarted,
  ]);
  expect(
    getBreadcrumbItems(page, treeWithRoot, {
      includeRoot: { url: "/custom-root" },
      includePage: true,
    }),
  ).toStrictEqual([{ name: "Docs", url: "/custom-root" }, guides, gettingStarted]);
});

test("`searchPath` gives the path that a search of the tree finds, with the separator before each node", () => {
  const nodes: Node[] = [
    { type: "page", name: "Home", url: "/" },
    { type: "separator", name: "Guides" },
    {
      type: "folder",
      name: "Guide",
      index: { type: "page", name: "Guide", url: "/guide" },
      children: [
        { type: "separator", name: "Start" },
        { type: "page", name: "Install", url: "/guide/install" },
        { type: "separator", name: "More" },
        {
          type: "folder",
          name: "Deep",
          children: [{ type: "page", name: "Twice", url: "/twice" }],
        },
        { type: "page", name: "Index again", url: "/guide" },
      ],
    },
    { type: "page", name: "Twice again", url: "/twice" },
    { type: "page", name: "External", url: "https://example.com/" },
  ];
  const urls = ["/", "/guide", "/guide/install", "/twice", "https://example.com/", "/missing"];

  for (const url of urls) {
    expect(searchPath(nodes, url), url).toStrictEqual(
      findPath(nodes, (node) => node.type === "page" && node.url === url),
    );
  }

  expect(searchPath(nodes, "guide/install/")).toBe(searchPath(nodes, "/guide/install"));
});
