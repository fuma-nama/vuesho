// These tests build and serve sites with the builds of the packages, so run `pnpm build` first.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, expect, test } from "vitest";
import { build, runVuesho } from "@vuesho/testing/cli";
import { listenDev, startDev, writeProject } from "@vuesho/testing/project";
import { getGraphPath } from "../src/route";
import type { Graph } from "../src/ui/components/graph-view";

const pkg = path.resolve(import.meta.dirname, "..");

beforeAll(() => {
  expect(existsSync(path.join(pkg, "dist/index.js")), "build the packages first: pnpm build").toBe(
    true,
  );
});

/**
 * A site with the plugins `plugins`, whose page `/map` shows `SiteGraph` with a slot that writes the titles of the
 * pages of the graph it receives, and the files `files`.
 */
const writeSite = (plugins: string, files: Record<string, string> = {}) =>
  writeProject(
    {
      ...files,
      "package.json": JSON.stringify({
        type: "module",
        dependencies: { "@vuesho/graph-view": "*", vuesho: "*" },
      }),
      "vuesho.config.ts": `import { graphViewPlugin } from "@vuesho/graph-view";
import { createSite, recommendedPreset } from "vuesho/config";
import { defineDocs } from "vuesho/content";

const docs = defineDocs();

export default createSite(docs.toSource()).plugins(${plugins});
`,
      "content/index.md": "---\ntitle: Home\n---\n\nSee [the map](./map.md).\n",
      "content/map.md":
        '---\ntitle: Map\n---\n\n<SiteGraph v-slot="{ graph }">\n\nPages: {{ graph.nodes.map((node) => node.text).join() }}.\n\n</SiteGraph>\n',
    },
    undefined,
    ["@vuesho/graph-view"],
  );

const graph: Graph = {
  nodes: [
    { id: "/", url: "/", text: "Home" },
    { id: "/map", url: "/map", text: "Map" },
  ],
  links: [{ source: "/", target: "/map" }],
};

// The tag of `SiteGraph`, which has no Markdown form, around what its slot rendered on the server, with no graph, as the
// browser loads the graph once the page is mounted.
const markdown = "# Map\n\n<SiteGraph>\nPages: .\n</SiteGraph>\n";

test(
  "a page with `SiteGraph` and a slot builds, and its Markdown and HTML hold no part of the graph",
  { timeout: 180_000 },
  async () => {
    const root = await writeSite("recommendedPreset(), graphViewPlugin()");
    build(root);
    const read = (file: string) => readFileSync(path.join(root, ".output/public", file), "utf8");
    expect(read("map.md")).toBe(markdown);
    expect(JSON.parse(read(getGraphPath("en")))).toEqual(graph);
    const html = read("map/index.html");
    expect(html).toContain("Pages: .");
    expect(html).not.toContain(getGraphPath("en"));
  },
);

test(
  "on a server, the Markdown of the page and the graph are the same in any order of requests, also at once",
  { timeout: 180_000 },
  async () => {
    const root = await writeSite("recommendedPreset(), graphViewPlugin()");
    const graphPath = getGraphPath("en");
    // Each order on a server of its own, which renders the page and the graph on its first request of them.
    const orders = [
      ["/map.md", graphPath],
      [graphPath, "/map.md"],
      ["/map", graphPath, "/map.md"],
    ];

    for (const [i, order] of orders.entries()) {
      const origin = await listenDev(await startDev(root));
      const responses = new Map<string, Response>();
      const get = async (url: string) => void responses.set(url, await fetch(origin + url));
      // The last order requests every path at once, so the graph is read while the page renders.
      if (i === orders.length - 1) await Promise.all(order.map(get));
      else for (const url of order) await get(url);

      const own = responses.get(graphPath)!;
      expect(own.status, order.join(", ")).toBe(200);
      expect(await own.json(), order.join(", ")).toEqual(graph);
      expect(await responses.get("/map.md")!.text(), order.join(", ")).toBe(markdown);
      if (responses.has("/map")) expect(responses.get("/map")!.status).toBe(200);
    }
  },
);

test(
  "a site that renders `SiteGraph` without `graphViewPlugin()` fails to build, and names the plugin to add",
  { timeout: 180_000 },
  async () => {
    // The site gives its pages the component itself, which the plugin otherwise gives them.
    const root = await writeSite("recommendedPreset()", {
      "src/components/content/SiteGraph.ts":
        'export { SiteGraph as default } from "@vuesho/graph-view/client";\n',
    });
    const { status, log } = runVuesho(["build", root]);
    expect(status, log).not.toBe(0);
    expect(log).toContain(
      "add `graphViewPlugin()` of `@vuesho/graph-view` to `.plugins()` of the site",
    );
  },
);
