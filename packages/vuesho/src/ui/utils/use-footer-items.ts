import { computed, type ComputedRef } from "vue";
import type * as PageTree from "vuesho/page-tree";
import { useTreeContext } from "../contexts/tree";

const footerCache = new WeakMap<PageTree.Root | PageTree.Folder, PageTree.Item[]>();

/** @returns The page tree items as a flat list, from which the footer items are taken */
export function useFooterItems(): ComputedRef<PageTree.Item[]> {
  const { root } = useTreeContext();

  return computed(() => {
    const cached = footerCache.get(root.value);
    if (cached) return cached;

    const list: PageTree.Item[] = [];
    function onNode(node: PageTree.Node) {
      if (node.type === "folder") {
        if (node.index) onNode(node.index);
        for (const child of node.children) onNode(child);
      } else if (node.type === "page" && !node.external) {
        list.push(node);
      }
    }

    for (const child of root.value.children) onNode(child);
    footerCache.set(root.value, list);
    return list;
  });
}
