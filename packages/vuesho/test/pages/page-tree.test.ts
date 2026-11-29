import { expect, test } from "vitest";
import { getSiteContext } from "../../src/site/context";
import { createSite } from "../../src/site/site";
import { recommendedPreset } from "../../src/plugins/preset";
import { toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import type { PageTree, Source, SourceFile } from "../../src/site/types";
import {
  findNeighbour,
  findParent,
  findProjection,
  findSiblings,
  flattenTree,
  getPageTreeRoots,
  selectTreeRoot,
  visit,
} from "../../src/content/page-tree";
import { collectionOf } from "../collection";
import { collection, indexedDocuments, serveWithTheme } from "../sites";

const get = serveWithTheme(
  createSite(collection.toSource())
    .plugins(recommendedPreset())
    .config({ site: { name: "Docs", baseUrl: "https://example.com" } }),
);

test("serves the data of the site", async () => {
  const site: SiteData = await (await get(toSiteDataPath("en"))).json();
  expect(site.site).toEqual({ name: "Docs" });
  expect(site.tree).toMatchObject({ $fumadocs_loader: "page-tree" });
  expect((site.tree.data as PageTree.Root).children).toEqual([
    expect.objectContaining({ type: "page", name: "Home", url: "/" }),
    expect.objectContaining({
      type: "folder",
      name: "Guide",
      children: [expect.objectContaining({ type: "page", name: "Install", url: "/guide/install" })],
    }),
  ]);
});

test("the search index has the breadcrumbs of each page, from its page tree", async () => {
  const documents = await indexedDocuments(await get("/_vuesho/search/en.json"));
  const page = (url: string) => documents.find((doc) => doc.type === "page" && doc.url === url);
  expect(page("/guide/install")?.breadcrumbs).toEqual(["Guide"]);
  expect(page("/")?.breadcrumbs).toBeUndefined();
});

test("keeps a second source out of the sidebar of the docs with `meta.json`", async () => {
  const blog = collectionOf({ "hello.mdx": { title: "Hello" } }).toSource({
    baseDir: "blog",
  });
  const names = (tree: PageTree.Root) =>
    tree.children.map((node) => (node.type === "folder" ? `${node.name}/` : node.name));
  const treeOf = async (docs: Source, baseDir?: string) => {
    await serveWithTheme(createSite({ docs: { ...docs, baseDir }, blog }))("/");
    return getSiteContext().getPageTree();
  };

  // With the docs at the root, their `meta.json` is the root's, and it leaves out the folder of the blog.
  const atRoot = collectionOf({
    "index.mdx": { title: "Home" },
    "meta.json": { pages: ["...", "!blog"] },
  });
  expect(names(await treeOf(atRoot.toSource()))).toEqual(["Home"]);

  const inFolder = collectionOf({
    "index.mdx": { title: "Home" },
    "meta.json": { title: "Docs", root: true },
  });
  const tree = await treeOf(inFolder.toSource(), "docs");
  expect(names(tree)).toEqual(["Blog/", "Docs/"]);
  expect(tree.children[1]).toMatchObject({ type: "folder", root: true });

  expect(names(selectTreeRoot(tree, "docs"))).toEqual(["Home"]);
  expect(names(selectTreeRoot(tree, "blog"))).toEqual(["Hello"]);
  expect(() => selectTreeRoot(tree, "nope")).toThrow(
    'The page tree has no folder "nope": its folders are "blog", "docs".',
  );
});

test("the utilities of `vuesho/page-tree` read the tree of the site", async () => {
  const page = (path: string, title: string): SourceFile => ({
    type: "page",
    path,
    data: { title },
  });
  const meta = (path: string, data: object): SourceFile => ({ type: "meta", path, data });
  await serveWithTheme(
    createSite({
      files: [
        page("index.md", "Home"),
        page("guide/install.md", "Install"),
        page("guide/deploy.md", "Deploy"),
        page("api/index.md", "API"),
        page("api/client.md", "Client"),
        meta("meta.json", { pages: ["index", "guide", "api"] }),
        meta("guide/meta.json", { title: "Guide", pages: ["install", "deploy"] }),
        meta("api/meta.json", { title: "API", root: true }),
      ],
    }),
  )("/");
  const tree = getSiteContext().getPageTree();
  const nameOf = (node: { name?: unknown } | undefined) => node?.name;
  const neighbours = (url: string, options?: { separateRoot?: boolean }) => {
    const { previous, next } = findNeighbour(tree, url, options);
    return [nameOf(previous), nameOf(next)];
  };

  expect(neighbours("/guide/install")).toEqual(["Home", "Deploy"]);
  // A root folder is a tab of the sidebar, so its pages are neighbours of each other only, unless
  // `separateRoot: false`.
  expect(neighbours("/api")).toEqual([undefined, "Client"]);
  expect(neighbours("/api", { separateRoot: false })).toEqual(["Deploy", "Client"]);
  expect(nameOf(findParent(tree, "/guide/deploy"))).toBe("Guide");
  expect(findSiblings(tree, "/guide/install").map(nameOf)).toEqual(["Deploy"]);
  expect(getPageTreeRoots(tree).map(nameOf)).toEqual(["API", tree.name]);
  expect(flattenTree(tree.children).map(nameOf)).toEqual([
    "Home",
    "Install",
    "Deploy",
    "API",
    "Client",
  ]);
});

test("`findProjection` finds the page at the same path in another root folder", async () => {
  const page = (path: string, title: string): SourceFile => ({
    type: "page",
    path,
    data: { title },
  });
  const meta = (path: string, data: object): SourceFile => ({ type: "meta", path, data });
  await serveWithTheme(
    createSite({
      files: [
        page("v1/index.md", "V1"),
        page("v1/guide/install.md", "Install 1"),
        page("v2/index.md", "V2"),
        page("v2/guide/install.md", "Install 2"),
        page("v2/guide/deploy.md", "Deploy 2"),
        meta("v1/meta.json", { title: "V1", root: true }),
        meta("v2/meta.json", { title: "V2", root: true }),
      ],
    }),
  )("/v1");
  const [v1, v2] = getSiteContext().getPageTree().children as [PageTree.Folder, PageTree.Folder];
  const pageAt = (folder: PageTree.Folder, url: string) =>
    flattenTree([folder]).find((item) => item.url === url)!;

  expect(findProjection(v1, v2, pageAt(v1, "/v1/guide/install"))?.url).toBe("/v2/guide/install");
  expect(findProjection(v2, v1, pageAt(v2, "/v2/guide/install"))?.url).toBe("/v1/guide/install");
  expect(findProjection(v2, v1, pageAt(v2, "/v2/guide/deploy"))).toBeUndefined();
});

test("`visit` skips the children of a node, stops, and replaces a node", () => {
  const item = (name: string): PageTree.Item => ({ type: "page", name, url: `/${name}` });
  const tree = (): PageTree.Root => ({
    name: "Root",
    children: [
      { type: "folder", name: "A", children: [item("a1"), item("a2")] },
      item("b"),
      { type: "folder", name: "C", children: [item("c1")] },
    ],
  });
  const visited = (stopAt: string, result: "skip" | "break") => {
    const names: unknown[] = [];
    visit(tree(), (node) => {
      names.push(node.name);
      if (node.name === stopAt) return result;
    });
    return names;
  };

  expect(visited("A", "skip")).toEqual(["Root", "A", "b", "C", "c1"]);
  expect(visited("b", "break")).toEqual(["Root", "A", "a1", "a2", "b"]);
  const replaced = visit(tree(), (node) =>
    node.type === "page" ? { ...node, name: `${String(node.name)}!` } : undefined,
  );
  expect(flattenTree(replaced.children).map((page) => page.name)).toEqual([
    "a1!",
    "a2!",
    "b!",
    "c1!",
  ]);
});
