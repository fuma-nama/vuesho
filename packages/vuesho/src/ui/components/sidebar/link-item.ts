import { defineComponent, h, toRef, type Component, type PropType } from "vue";
import { useRoute } from "vuesho/client";
import { isLinkItemActive, type LinkItemType } from "../../layouts/shared";
import { renderNode } from "../../utils/render-node";
import type * as Base from "./base";

type InternalComponents = Record<
  keyof Pick<
    typeof Base,
    | "SidebarFolder"
    | "SidebarFolderLink"
    | "SidebarFolderContent"
    | "SidebarFolderTrigger"
    | "SidebarItem"
  >,
  Component
>;

type Item = Exclude<LinkItemType, { type: "icon" }>;

export function createLinkItemRenderer({
  SidebarFolder,
  SidebarFolderContent,
  SidebarFolderLink,
  SidebarFolderTrigger,
  SidebarItem,
}: InternalComponents) {
  const SidebarLinkItem: Component = defineComponent({
    name: "SidebarLinkItem",
    props: { item: { type: Object as PropType<Item>, required: true } },
    setup(props) {
      const route = useRoute();
      const pathname = toRef(() => route.path);

      return () => {
        const item = props.item;
        const active = isLinkItemActive(item, pathname.value);
        if (item.type === "custom") return h("div", null, [renderNode(item.children)]);

        if (item.type === "menu") {
          return h(SidebarFolder, null, () => [
            item.url
              ? h(SidebarFolderLink, { href: item.url, active, external: item.external }, () => [
                  renderNode(item.icon),
                  renderNode(item.text),
                ])
              : h(SidebarFolderTrigger, null, () => [renderNode(item.icon), renderNode(item.text)]),
            h(SidebarFolderContent, null, () =>
              item.items.map((child, i) => h(SidebarLinkItem, { key: i, item: child })),
            ),
          ]);
        }

        return h(
          SidebarItem,
          { href: item.url, external: item.external, active },
          // Pass the `icon` slot only with an icon, because the slot of `SidebarItem` has a default.
          item.icon
            ? { icon: () => renderNode(item.icon), default: () => renderNode(item.text) }
            : { default: () => renderNode(item.text) },
        );
      };
    },
  });

  return SidebarLinkItem;
}
