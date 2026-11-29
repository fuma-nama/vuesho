// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { createApp, h, nextTick } from "vue";
import { mount as mountApp } from "@vuesho/testing/dom";
import { createTestState } from "@vuesho/testing/state";
import { GraphView, type Graph, type Link, type Node } from "../src/ui/components/graph-view";
import { instances } from "./fixtures/force-graph";

vi.mock("force-graph", () => import("./fixtures/force-graph"));

const graph: Graph = {
  nodes: [
    { id: "/", url: "/", text: "Home", description: "Start here." },
    { id: "/install", url: "/install", text: "Install" },
  ],
  links: [{ source: "/", target: "/install" }],
};

afterEach(() => {
  instances.length = 0;
});

async function mount() {
  const { router, provide } = await createTestState();
  const push = vi.spyOn(router, "push").mockResolvedValue();
  const app = createApp({ render: () => h(GraphView, { graph }) });
  provide(app);
  return { ...mountApp(app), push };
}

test("draws the graph once mounted, with the neighbors of each node, and goes to the page of a clicked node", async () => {
  const { container, push } = await mount();
  const root = container.firstElementChild!;
  expect(root.className).toBe(
    "relative border h-[600px] [&_canvas]:size-full rounded-xl overflow-hidden bg-fd-background [--node-color:var(--color-purple-300)]",
  );
  await vi.waitFor(() => expect(instances).toHaveLength(1));
  const [fake] = instances;
  expect(root.contains(fake!.element)).toBe(true);
  const data = fake!.props.graphData as Graph;
  expect(data.nodes.map((node) => node.neighbors)).toEqual([["/install"], ["/"]]);
  // The graph of the props stays as it is.
  expect(graph.nodes[0]).not.toHaveProperty("neighbors");
  expect(Object.keys(fake!.forces)).toEqual(["link", "charge", "collision"]);
  expect(fake!.props.linkWidth).toBe(2);

  (fake!.props.onNodeClick as (node: Node) => void)(data.nodes[1]!);
  expect(push).toHaveBeenCalledWith("/install");
});

test("a hovered node shows its description, and the graph redraws its highlight", async () => {
  const { container } = await mount();
  await vi.waitFor(() => expect(instances).toHaveLength(1));
  const [fake] = instances;
  const data = fake!.props.graphData as Graph;
  expect(fake!.calls.nodeCanvasObject).toBe(1);

  (fake!.props.onNodeHover as (node: Node | null) => void)({ ...data.nodes[0]!, x: 10, y: 20 });
  await nextTick();
  const tooltip = container.querySelector(".bg-fd-popover") as HTMLElement;
  expect(tooltip.textContent?.trim()).toBe("Start here.");
  expect(tooltip.style.top).toBe("24px");
  expect(tooltip.style.left).toBe("14px");
  // Setting the props again redraws the graph, as each render of `react-force-graph-2d` does.
  expect(fake!.calls.nodeCanvasObject).toBe(2);
  const link: Link = { source: data.nodes[0], target: data.nodes[1] };
  expect(typeof (fake!.props.linkColor as (link: Link) => string)(link)).toBe("string");

  (fake!.props.onNodeHover as (node: Node | null) => void)({ ...data.nodes[1]!, x: 0, y: 0 });
  await nextTick();
  expect(container.querySelector(".bg-fd-popover")?.textContent?.trim()).toBe("No description");
  (fake!.props.onNodeHover as (node: Node | null) => void)(null);
  await nextTick();
  expect(container.querySelector(".bg-fd-popover")).toBeNull();
});

test("unmounting destroys the graph", async () => {
  const { unmount } = await mount();
  await vi.waitFor(() => expect(instances).toHaveLength(1));
  unmount();
  expect(instances[0]!.destroyed).toBe(true);
});
