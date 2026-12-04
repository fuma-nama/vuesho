import { defineComponent, Fragment, h, type Component, type PropType, type VNode } from "vue";
import type * as PageTree from "vuesho/page-tree";
import { useTreeContext, useTreePath } from "../../contexts/tree";
import { useRoute } from "vuesho/client";
import { isActive } from "../../utils/urls";
import { renderNode } from "../../utils/render-node";
import type * as Base from "./base";

export interface SidebarPageTreeComponents {
  /** Receives the page as `item`. */
  Item: Component;
  /** Receives the folder as `item`, and its nodes as the default slot. */
  Folder: Component;
  /** Receives the separator as `item`. */
  Separator: Component;
}

type InternalComponents = Record<
  keyof Pick<
    typeof Base,
    | "SidebarSeparator"
    | "SidebarFolder"
    | "SidebarFolderLink"
    | "SidebarFolderContent"
    | "SidebarFolderTrigger"
    | "SidebarItem"
  >,
  Component
>;

const component = { type: [Object, Function] as PropType<Component> };

export function createPageTreeRenderer({
  SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarSeparator,
  SidebarItem,
}: InternalComponents) {
  // Every node renders in this component's render function instead of in a component of its own, so the sidebar of a
  // page doesn't create a component instance for each of its nodes.
  return defineComponent({
    name: "SidebarPageTree",
    props: { Item: component, Folder: component, Separator: component },
    setup(props) {
      const { root } = useTreeContext();
      const route = useRoute();
      const path = useTreePath();

      const renderList = (nodes: PageTree.Node[]): VNode[] =>
        nodes.map((node, i) => renderTreeNode(node, i));

      function renderTreeNode(node: PageTree.Node, key: number): VNode {
        const pathname = route.path;

        if (node.type === "separator") {
          if (props.Separator) return h(props.Separator, { key, item: node });
          return h(SidebarSeparator, { key }, () => [renderNode(node.icon), renderNode(node.name)]);
        }

        if (node.type === "folder") {
          if (props.Folder)
            return h(props.Folder, { key, item: node }, () => renderList(node.children));

          return h(
            SidebarFolder,
            {
              key,
              collapsible: node.collapsible,
              active: path.value.includes(node),
              defaultOpen: node.defaultOpen,
            },
            () => [
              node.index
                ? h(
                    SidebarFolderLink,
                    {
                      href: node.index.url,
                      active: isActive(node.index.url, pathname),
                      external: node.index.external,
                    },
                    () => [renderNode(node.icon), renderNode(node.name)],
                  )
                : h(SidebarFolderTrigger, null, () => [
                    renderNode(node.icon),
                    renderNode(node.name),
                  ]),
              h(SidebarFolderContent, null, () => renderList(node.children)),
            ],
          );
        }

        if (props.Item) return h(props.Item, { key, item: node });
        return h(
          SidebarItem,
          {
            key,
            href: node.url,
            external: node.external,
            active: isActive(node.url, pathname),
          },
          // Pass the `icon` slot only with an icon, because the slot of `SidebarItem` has a default.
          node.icon
            ? { icon: () => renderNode(node.icon), default: () => renderNode(node.name) }
            : { default: () => renderNode(node.name) },
        );
      }

      return () => h(Fragment, { key: root.value.$id }, renderList(root.value.children));
    },
  });
}
