import { h, type FunctionalComponent } from "vue";
import { visit } from "../content/page-tree";
import type * as PageTree from "../content/page-tree";
import type { SerializedPageTree } from "../site/types";

function html(content: string, props: { class?: string } = {}): FunctionalComponent {
  return () => h("span", { ...props, innerHTML: content });
}

// The server renders every page in a new app from the same site data, so each serialized tree is deserialized once
// and the result is shared. Nothing modifies its nodes.
const deserializedTrees = new WeakMap<SerializedPageTree, PageTree.Root>();

export function deserializePageTree(serialized: SerializedPageTree): PageTree.Root {
  let tree = deserializedTrees.get(serialized);
  if (tree) return tree;

  // Copy the nodes, because callers may still read the serialized tree.
  tree = visit(serialized.data as PageTree.Root, (item) => {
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

  deserializedTrees.set(serialized, tree);
  return tree;
}
