// jsdom has no canvas, so a test replaces `force-graph` with this instance, which records the props it is given:
// `vi.mock("force-graph", () => import("./fixtures/force-graph"))`.
export const instances: FakeGraph[] = [];

export default class FakeGraph {
  props: Record<string, unknown> = {};
  calls: Record<string, number> = {};
  forces: Record<string, unknown> = {};
  destroyed = false;
  constructor(public element: HTMLElement) {
    instances.push(this);
    for (const name of [
      "graphData",
      "linkWidth",
      "enableNodeDrag",
      "enableZoomInteraction",
      "nodeCanvasObject",
      "linkColor",
      "onNodeHover",
      "onNodeClick",
    ]) {
      (this as unknown as Record<string, (value: unknown) => FakeGraph>)[name] = (value) => {
        this.props[name] = value;
        this.calls[name] = (this.calls[name] ?? 0) + 1;
        return this;
      };
    }
  }
  d3Force(name: string, force: unknown) {
    this.forces[name] = force;
    return this;
  }
  graph2ScreenCoords(x: number, y: number) {
    return { x, y };
  }
  _destructor() {
    this.destroyed = true;
  }
}
