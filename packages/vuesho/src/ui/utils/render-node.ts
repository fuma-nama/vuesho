import { h, isVNode, type Component, type FunctionalComponent } from "vue";
import { VueshoError } from "vuesho/internal";

/**
 * A value of layout data that renders, like the `text` or `icon` of a link item or the name of a page tree node: a
 * string, a number or a component.
 */
type DataNode = string | number | Component;

// Vue renders a VNode in one place only, and its `Component` type accepts one, so a VNode is refused as it renders.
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
RenderNode.inheritAttrs = false;
