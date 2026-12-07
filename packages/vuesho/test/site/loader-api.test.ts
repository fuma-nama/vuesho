import { expect, test, vi } from "vitest";
import { createSSRApp, defineComponent, h, type PropType } from "vue";
import { renderToString } from "vue/server-renderer";
import { getSiteContext } from "../../src/site/context";
import type { Plugin } from "../../src/site/plugin";
import { moduleKey } from "../../src/markdown/site";
import { toPageDataPath, toSiteDataPath, type SiteData } from "../../src/pages/app-data";
import { createSite, type ContentOptions, type InferAppShape } from "../../src/site/site";
import type { PageContent, PageTree, Source } from "../../src/site/types";
import { lucideIconsPlugin } from "../../src/plugins/lucide-icons";
import { statusBadgesPlugin } from "../../src/plugins/status-badges";
import { deserializePageTree } from "../../src/app/page-tree";
import type { ContentPage } from "../../src/app/index";
import type { Theme } from "../../src/app/theme";
import { baseTheme } from "../../src/theme";
import Docs from "../../src/theme/layouts/Docs";
import { serve } from "@vuesho/testing/serve";

const Rocket = () => h("svg", { class: "rocket" });

const source: Source<{
  pageData: { title: string; status?: string; icon?: string | typeof Rocket };
  metaData: { title?: string; icon?: string | typeof Rocket; pages?: string[] };
}> = {
  files: [
    { type: "page", path: "index.md", data: { title: "Home", icon: Rocket } },
    { type: "page", path: "guide/install.md", data: { title: "Install", status: "new" } },
    { type: "page", path: "guide/deploy.md", data: { title: "Deploy", icon: "Rocket" } },
    { type: "meta", path: "guide/meta.json", data: { title: "Guide", icon: Rocket } },
  ],
};

async function treesOf(
  options: ContentOptions<typeof source, undefined> = {},
  ...plugins: Plugin<SourceShape>[]
) {
  const get = serve(createSite(source, options).plugins(...plugins));
  const site: SiteData = await (await get(toSiteDataPath("en"))).json();
  return { site, get, server: getSiteContext().getPageTree() };
}

type SourceShape = InferAppShape<typeof source, undefined>;

const pageNamed = (tree: PageTree.Root | PageTree.Folder, url: string) =>
  tree.children
    .flatMap((node) => (node.type === "folder" ? node.children : [node]))
    .find((node) => node.type === "page" && node.url === url) as PageTree.Item | undefined;

test("an icon a source's data holds is rendered to HTML for the browser, once per component", async () => {
  const { site, get } = await treesOf();
  const data = site.tree.data as PageTree.Root;
  expect(site.tree.$fumadocs_loader).toBe("page-tree");
  expect(pageNamed(data, "/")).toMatchObject({ name: "Home", icon: '<svg class="rocket"></svg>' });
  expect(data.children[1]).toMatchObject({
    type: "folder",
    name: "Guide",
    icon: '<svg class="rocket"></svg>',
  });
  expect(pageNamed(data.children[1] as PageTree.Folder, "/guide/deploy")?.icon).toBe("Rocket");

  const content: PageContent = await (await get(toPageDataPath("/"))).json();
  expect(content.kind === "content" && content.data).toEqual({
    title: "Home",
    icon: '<svg class="rocket"></svg>',
  });
});

test("the `icon` option gives a component, and runs on a node without an icon", async () => {
  const resolve = vi.fn((icon: string | undefined) => (icon === undefined ? "📄" : Rocket));
  const { site } = await treesOf({ icon: resolve });
  const data = site.tree.data as PageTree.Root;
  const guide = data.children[1] as PageTree.Folder;
  expect(pageNamed(guide, "/guide/deploy")?.icon).toBe('<svg class="rocket"></svg>');
  expect(pageNamed(guide, "/guide/install")?.icon).toBe("📄");
  expect(resolve).not.toHaveBeenCalledWith(Rocket);
});

test("the Lucide plugin gives the icons of `@lucide/vue` by name, a default one, and warns on an unknown name", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const withUnknown: typeof source = {
    files: [...source.files, { type: "page", path: "x.md", data: { title: "X", icon: "Nope" } }],
  };
  const get = serve(createSite(withUnknown).plugins(lucideIconsPlugin({ defaultIcon: "File" })));
  const site: SiteData = await (await get(toSiteDataPath("en"))).json();
  const data = site.tree.data as PageTree.Root;
  const guide = data.children.find((node) => node.type === "folder") as PageTree.Folder;
  expect(pageNamed(guide, "/guide/deploy")?.icon).toContain("lucide-rocket");
  expect(pageNamed(guide, "/guide/install")?.icon).toContain("lucide-file");
  expect(warn).toHaveBeenCalledWith(
    '[Vuesho] The icon "Nope" isn\'t an icon of Lucide: use the name of one from https://lucide.dev/icons, like "BookOpen".',
  );
  expect(pageNamed(data, "/x")?.icon).toBeUndefined();
  warn.mockRestore();
});

test("a status badge decorates a name, and the fields a plugin's `transformPageTree` gives reach the browser", async () => {
  const fields: Plugin = {
    name: "fields",
    transformPageTree: {
      folder: (node) => ({ ...node, accent: { color: "red", depth: 1 } }),
    },
  };
  const titles: string[] = [];
  const { site, server } = await treesOf(
    {},
    statusBadgesPlugin(),
    {
      name: "typed",
      transformPageTree: {
        file(node, path) {
          const file = path ? this.storage.read(path) : undefined;
          if (file?.format === "page") titles.push(file.data.title);
          return node;
        },
      },
    },
    fields,
  );
  expect(titles).toContain("Install");
  const guide = (site.tree.data as PageTree.Root).children[1] as PageTree.Folder;
  expect(pageNamed(guide, "/guide/install")).toMatchObject({
    name: '<!--[-->Install<span data-status="new">new</span><!--]-->',
    status: "new",
  });
  expect(guide).toMatchObject({ accent: { color: "red", depth: 1 } });
  const install = pageNamed(server.children[1] as PageTree.Folder, "/guide/install")!;
  expect(typeof install.name).toBe("object");

  const tree = deserializePageTree(site.tree);
  const app = createSSRApp(
    defineComponent(() => () => {
      const node = pageNamed(tree, "/")!;
      return h("p", [h(node.icon as never), h(node.name as never)]);
    }),
  );
  expect(await renderToString(app)).toBe(
    '<p><span><svg class="rocket"></svg></span><span class="fd-page-tree-item-name">Home</span></p>',
  );
});

test("the loader's hooks of plugins run in plugin order, each storage changed before the tree is built", async () => {
  const seen: string[] = [];
  const hooks = (name: string): Plugin<SourceShape> => ({
    name,
    transformStorage({ storage }) {
      seen.push(`${name}:storage`);
      const file = storage.read("guide/deploy.md");
      if (file?.format === "page") {
        storage.write(file.path, {
          ...file,
          data: { ...file.data, title: `${file.data.title}+${name}` },
        });
      }
    },
    transformPageTree: { root: (node) => (seen.push(`${name}:tree`), node) },
  });
  const { site } = await treesOf(
    {
      pageTree: { transformers: [{ root: (node) => (seen.push("site:tree"), node) }] },
    },
    hooks("a"),
    { name: "none" },
    hooks("b"),
  );
  expect(seen).toEqual(["a:storage", "b:storage", "site:tree", "a:tree", "b:tree"]);
  const guide = (site.tree.data as PageTree.Root).children[1] as PageTree.Folder;
  expect(pageNamed(guide, "/guide/deploy")?.name).toBe("Deploy+a+b");
});

test("a value of a node that the browser can't receive fails, naming the node and the field", async () => {
  const get = serve(
    createSite(source).plugins({
      name: "map",
      transformPageTree: {
        file: (node) => (node.url === "/guide/install" ? { ...node, when: new Map() } : node),
      },
    }),
  );
  await expect(get(toSiteDataPath("en"))).rejects.toThrow(
    'The page node "Install" at "/guide/install" of the page tree has `when`, an instance of Map, which the browser can\'t receive',
  );
});

test("the tree of the server is the loader's: its nodes find their page and meta file, and their files stay there", async () => {
  const { site, server } = await treesOf();
  const loader = getSiteContext().getLoader();
  const guide = server.children[1] as PageTree.Folder;
  expect(loader.getNodeMeta(guide as never)?.path).toBe("guide/meta.json");
  expect(loader.getNodePage(pageNamed(guide, "/guide/install") as never)?.data.title).toBe(
    "Install",
  );
  expect(pageNamed(guide, "/guide/install")?.$ref).toBe("guide/install.md");

  const sent = site.tree.data as PageTree.Root;
  expect(sent.children[1]).toMatchObject({
    $ref: { folder: "guide", meta: "guide/meta.json" },
  });
  expect(pageNamed(sent.children[1] as PageTree.Folder, "/guide/install")?.$ref).toBe(
    "guide/install.md",
  );
  expect(await loader.serializePageTree(server as never)).toEqual(site.tree);
});

test("a plugin's `transformPageTree.root` replaces the whole tree", async () => {
  const replaced: PageTree.Root = {
    name: "Other",
    children: [{ type: "page", name: h("b", "Only"), url: "/only" }],
  };
  const { site, server } = await treesOf(
    {},
    { name: "replace", transformPageTree: { root: () => replaced } },
  );
  expect(server).toMatchObject({ name: "Other", children: [{ url: "/only" }] });
  expect(site.tree.data).toEqual({
    name: "Other",
    children: [{ type: "page", name: "<b>Only</b>", url: "/only" }],
  });
});

test("a tab of a root folder links to the page at the same path in it, from the files the browser receives", async () => {
  const versions: Source = {
    files: [
      { type: "meta", path: "v1/meta.json", data: { title: "v1", root: true } },
      { type: "meta", path: "v2/meta.json", data: { title: "v2", root: true } },
      { type: "page", path: "v1/index.md", data: { title: "v1" } },
      { type: "page", path: "v1/guide/install.md", data: { title: "Install" } },
      { type: "page", path: "v2/index.md", data: { title: "v2" } },
      { type: "page", path: "v2/guide/install.md", data: { title: "Install" } },
    ],
  };
  const Layout = defineComponent({
    props: { page: { type: Object as PropType<ContentPage>, required: true } },
    setup: (props) => () => h(Docs, { page: props.page, layoutProps: { tabMode: "top" } }),
  });
  const theme: Theme = { extends: baseTheme, layouts: { default: Layout } };
  const get = serve(createSite(versions), { app: { theme } });
  const html = await (await get("/v1/guide/install")).text();
  const tabs = html
    .replace(/<!--[^>]*-->/g, "")
    .matchAll(
      /<a (?![^>]*data-active)[^>]*href="([^"]*)"[^>]*><span class="fd-page-tree-item-name">([^<]*)<\/span><\/a>/g,
    );
  expect([...tabs].map(([, href, name]) => [name, href])).toEqual([
    ["v1", "/v1/guide/install"],
    ["v2", "/v2/guide/install"],
  ]);
});

test("the icon of a link of the layout props is rendered to HTML", async () => {
  const get = serve(
    createSite(source).config({
      ui: {
        layoutProps: {
          links: [
            { type: "icon", text: "Rocket", icon: Rocket, url: "/rocket" },
            { text: "Emoji", icon: "<b>", url: "/emoji" },
          ],
        },
      },
    }),
  );
  const site: SiteData = await (await get(toSiteDataPath("en"))).json();
  expect(site.layoutProps.links).toEqual([
    { type: "icon", text: "Rocket", icon: '<svg class="rocket"></svg>', url: "/rocket" },
    { text: "Emoji", icon: "&lt;b&gt;", url: "/emoji" },
  ]);
});

test("a value of page data follows the same rule: a node is HTML, and another value that isn't JSON fails", async () => {
  const pages: Source<{ pageData: { title: string } & Record<string, unknown>; metaData: {} }> = {
    files: [
      {
        type: "page",
        path: "a.md",
        data: { title: "A", logo: Rocket, list: [Rocket, undefined, new Date(0)], gone: undefined },
      },
      { type: "page", path: "b.md", data: { title: "B", a: [{ b: new Map() }] } },
    ],
  };
  const get = serve(createSite(pages));
  const content: PageContent = await (await get(toPageDataPath("/a"))).json();
  expect(content.kind === "content" && content.data).toEqual({
    title: "A",
    logo: '<svg class="rocket"></svg>',
    list: ['<svg class="rocket"></svg>', null, "1970-01-01T00:00:00.000Z"],
  });
  await expect(get(toPageDataPath("/b"))).rejects.toThrow(
    'The page "/b" has `data.a[0].b`, an instance of Map, which the browser can\'t receive',
  );
});

test("the `icon` of a page crosses as HTML, like an icon of the page tree, and another field by the generic rule", async () => {
  const pages: Source<{
    pageData: { title: string; icon?: string | typeof Rocket; note?: string };
    metaData: {};
  }> = {
    files: [
      { type: "page", path: "a.md", data: { title: "A", icon: "<b>", note: "<b>" } },
      { type: "page", path: "b.md", data: { title: "B", icon: Rocket } },
    ],
  };
  const get = serve(createSite(pages));
  const dataOf = async (url: string) => {
    const content: PageContent = await (await get(toPageDataPath(url))).json();
    return content.kind === "content" ? content.data : undefined;
  };
  expect(await dataOf("/a")).toEqual({ title: "A", icon: "&lt;b&gt;", note: "<b>" });
  expect(await dataOf("/b")).toEqual({ title: "B", icon: '<svg class="rocket"></svg>' });
});

test("the page data that a page's Markdown gives is read only when a plugin names one of its fields", async () => {
  const load = vi.fn(async () => ({ pageData: { words: 3 } }) as never);
  const data = { title: "A", [moduleKey]: { file: "a.md", load } };
  const pages: Source<{ pageData: typeof data; metaData: {} }> = {
    files: [{ type: "page", path: "a.md", data }],
  };
  const pageDataOf = async (...plugins: Plugin[]) => {
    await serve(createSite(pages).plugins(...plugins))("/missing");
    const ctx = getSiteContext();
    return ctx.getPageData(ctx.getPages()[0]!);
  };
  expect(await pageDataOf()).not.toHaveProperty("words");
  expect(load).not.toHaveBeenCalled();
  const words = { name: "words", pageData: ["words"] } as Plugin;
  expect(await pageDataOf(words)).toMatchObject({ title: "A", words: 3 });
  expect(load).toHaveBeenCalledOnce();
});

test("a folder without a meta file whose only page is its index is a page, and folders without a title sort by name", async () => {
  const get = serve(
    createSite({
      files: [
        { type: "page", path: "index.md", data: { title: "Home" } },
        { type: "page", path: "zeta/one.md", data: { title: "One" } },
        { type: "page", path: "api/index.md", data: { title: "API" } },
        { type: "page", path: "beta/two.md", data: { title: "Two" } },
      ],
    }),
  );
  await get(toSiteDataPath("en"));
  const tree = getSiteContext().getPageTree();
  expect(tree.children.map((node) => [node.type, node.name])).toEqual([
    ["page", "Home"],
    ["page", "API"],
    ["folder", "Beta"],
    ["folder", "Zeta"],
  ]);
});
