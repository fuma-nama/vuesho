import { expect, test } from "vitest";
import type { Root } from "vuesho/page-tree";
import { getBreadcrumbItems } from "../../src/ui/breadcrumb";

// The cases of `test/index.test.ts` of `fumadocs-core`.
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
  name: "Docs",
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

test("the breadcrumb of a page lists the folders above it, by their index pages", () => {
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
