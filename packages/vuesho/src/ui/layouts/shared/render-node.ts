import { h, isVNode, type Component, type FunctionalComponent } from "vue";
import { VueshoError } from "vuesho/internal";

/**
 * A value of layout data that renders, like the `text` or `icon` of a link item or the name of a page tree node: a
 * string, a number or a component.
 */
export type DataNode = string | number | Component;

/**
 * Renders a node of layout data from a render function, as `RenderNode` does in a template. A number renders as text.
 * A VNode is refused: layout data renders again each time a component that shows it mounts, but Vue renders a VNode in
 * one place only, so it would show nothing after the first mount. Vue's `Component` type accepts a VNode, so this is
 * checked when it renders.
 */
export function renderNode(node: DataNode | undefined, attrs?: Record<string, unknown>) {
  if (isVNode(node)) {
    throw new VueshoError(
      "A VNode is given as a node of layout data, like the text of a link or a name of the page tree, which renders each time its part mounts, while a VNode renders in one place only: give a component instead, like `() => h(...)`.",
    );
  }

  if (typeof node === "string" || typeof node === "number") return String(node);
  if (node) return h(node, attrs);
}

/** Renders a node of layout data in a template, as `renderNode()` does in a render function. */
export const RenderNode: FunctionalComponent<{ node?: DataNode }> = (props, { attrs }) =>
  renderNode(props.node, attrs);

RenderNode.props = ["node"];
// `renderNode()` passes the attributes to the node's component itself.
RenderNode.inheritAttrs = false;
