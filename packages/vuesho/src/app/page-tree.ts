import { h, type FunctionalComponent } from "vue";
import { visit } from "../content/page-tree";
import type * as PageTree from "../content/page-tree";
import type { SerializedPageTree } from "../site/types";

function html(content: string, props: { class?: string } = {}): FunctionalComponent {
  return () => h("span", { ...props, innerHTML: content });
}

export function deserializePageTree(serialized: SerializedPageTree): PageTree.Root {
  // Copy the nodes, because callers may still read the serialized tree.
  return visit(serialized.data as PageTree.Root, (item) => {
    item = { ...item };
    if ("children" in item) item.children = [...item.children];
    if ("icon" in item && typeof item.icon === "string") {
      item.icon = html(item.icon);
    }
    if (typeof item.name === "string") {
      item.name = html(item.name, { class: "fd-page-tree-item-name" });
    }
    return item;
  });
}
