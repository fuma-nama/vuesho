// @vitest-environment jsdom
// The page of the graph renders its frame on the server and hydrates, then loads the graph and draws it in the browser.
// `hydration/server-entry.ts` does the server half.
import { expect, test, vi } from "vitest";
import { createContentSite } from "@vuesho/testing/app";
import { hydrate, setupHydration } from "@vuesho/testing/hydrate";
import { getGraphPath } from "../src/route";
import type { Graph } from "../src/ui/components/graph-view";
import { instances } from "./fixtures/force-graph";
import { entry } from "./hydration/entry";

vi.mock("force-graph", () => import("./fixtures/force-graph"));
setupHydration();

test("the page hydrates the frame of the graph, then loads the graph in the browser and draws it", async () => {
  const graph: Graph = {
    nodes: [
      { id: "/", url: "/", text: "Home" },
      { id: "/install", url: "/install", text: "Install" },
    ],
    links: [{ source: "/", target: "/install" }],
  };
  const fetch = vi.fn(async () => Response.json(graph));
  vi.stubGlobal("fetch", fetch);

  const { container } = await hydrate("graph", createContentSite(entry));
  // The frame keeps its size from the HTML of the server.
  expect(container.querySelector("main > div")?.className).toContain("h-[600px]");
  expect(fetch).toHaveBeenCalledWith(getGraphPath("en"));
  await vi.waitFor(() => {
    const drawn = instances.at(-1)?.props.graphData as Graph | undefined;
    expect(drawn?.nodes.map((node) => node.url)).toEqual(["/", "/install"]);
  });
});
