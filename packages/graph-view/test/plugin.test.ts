import { expect, test } from "vitest";
import { createSite, type Plugin } from "vuesho/config";
import { defineI18n } from "vuesho/i18n";
import { createFetchHandler } from "vuesho/server";
import { graphViewPlugin } from "../src";
import { getGraphPath } from "../src/route";
import type { Graph } from "../src/ui/components/graph-view";

type Files = Parameters<typeof createSite>[0] extends infer S
  ? (S & { files: unknown })["files"]
  : never;

/** A site of pages, each with the Markdown of its file in `texts`. */
function siteOf(files: Files, texts: Record<string, string>, i18n?: ReturnType<typeof defineI18n>) {
  const text: Plugin = { name: "text", getPageText: (page) => texts[page.path] };
  const site = createSite({ files } as never, i18n && { i18n }).plugins(text, graphViewPlugin());
  const handler = createFetchHandler({ site });
  return (path: string) => handler(new Request(`http://localhost${path}`));
}

const sorted = ({ nodes, links }: Graph) => ({
  nodes: [...nodes].sort((a, b) => a.url.localeCompare(b.url)),
  links: [...links].sort((a, b) =>
    `${a.source}>${a.target}`.localeCompare(`${b.source}>${b.target}`),
  ),
});

test("a node for each page, and a link for each link of a page that leads to a page", async () => {
  const get = siteOf(
    [
      { type: "page", path: "index.md", data: { title: "Home", description: "Start here." } },
      { type: "page", path: "guide/install.md", data: { title: "Install" } },
      { type: "page", path: "guide/deploy.md", data: { title: "Deploy" } },
    ],
    {
      "index.md": "Read [the guide](./guide/install.md), then [deploy](/guide/deploy#vercel).\n",
      // A relative link is read from the folder of the page, and a link to no page, out of the site or in code is none.
      "guide/install.md": [
        "Then [deploy](./deploy.md), or go [home](../index.md).",
        "",
        "See [Vue](https://vuejs.org) and [a missing page](./missing.md).",
        "",
        "```md",
        "[not a link](./deploy.md)",
        "```",
      ].join("\n"),
    },
  );
  const response = await get(getGraphPath("en"));
  expect(response.status).toBe(200);
  expect(sorted((await response.json()) as Graph)).toEqual({
    nodes: [
      { id: "/", url: "/", text: "Home", description: "Start here." },
      { id: "/guide/deploy", url: "/guide/deploy", text: "Deploy" },
      { id: "/guide/install", url: "/guide/install", text: "Install" },
    ],
    links: [
      { source: "/", target: "/guide/deploy" },
      { source: "/", target: "/guide/install" },
      { source: "/guide/install", target: "/" },
      { source: "/guide/install", target: "/guide/deploy" },
    ],
  });
});

test("a relative link of a page of a dynamic file is read from the folder its params fill", async () => {
  const get = siteOf(
    [
      {
        type: "page",
        path: "[framework]/deploy.md",
        data: { title: "Deploy", staticParams: [{ framework: "waku" }] },
      },
      { type: "page", path: "waku/install.md", data: { title: "Install" } },
    ],
    { "[framework]/deploy.md": "First [install](./install.md)." },
  );
  expect(sorted((await (await get(getGraphPath("en"))).json()) as Graph).links).toEqual([
    { source: "/waku/deploy", target: "/waku/install" },
  ]);
});

test("each language has the graph of its pages", async () => {
  const get = siteOf(
    [
      { type: "page", path: "index.md", data: { title: "Home" } },
      { type: "page", path: "install.md", data: { title: "Install" } },
      { type: "page", path: "index.cn.md", data: { title: "首页" } },
      { type: "page", path: "install.cn.md", data: { title: "安装" } },
    ],
    { "index.md": "[Install](./install.md)", "index.cn.md": "[安装](./install.md)" },
    defineI18n({ languages: ["en", "cn"], defaultLanguage: "en" }),
  );
  const cn = sorted((await (await get(getGraphPath("cn"))).json()) as Graph);
  expect(cn.nodes.map((node) => [node.url, node.text])).toEqual([
    ["/cn", "首页"],
    ["/cn/install", "安装"],
  ]);
  expect(cn.links).toEqual([{ source: "/cn", target: "/cn/install" }]);
  const en = sorted((await (await get(getGraphPath("en"))).json()) as Graph);
  expect(en.links).toEqual([{ source: "/en", target: "/en/install" }]);
});

test("the nodes keep the order of the pages, whichever page's text comes first", async () => {
  const files = [
    { type: "page", path: "a.md", data: { title: "A" } },
    { type: "page", path: "b.md", data: { title: "B" } },
  ];
  const slow: Plugin = {
    name: "text",
    getPageText: async (page) => {
      if (page.path === "a.md") await new Promise((resolve) => setTimeout(resolve, 20));
      return "";
    },
  };
  const site = createSite({ files } as never).plugins(slow, graphViewPlugin());
  const handler = createFetchHandler({ site });
  const graph = (await (
    await handler(new Request(`http://localhost${getGraphPath("en")}`))
  ).json()) as Graph;
  expect(graph.nodes.map((node) => node.url)).toEqual(["/a", "/b"]);
});
