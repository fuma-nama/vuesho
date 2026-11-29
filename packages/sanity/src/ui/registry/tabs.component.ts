import { type FunctionalComponent, type VNodeChild, h } from "vue";
import type { NodeRenderer, PortableTextComponentProps } from "@portabletext/vue";
import type { PortableTextBlock, TypedObject } from "@portabletext/types";
import { Tab, Tabs, TabsList, TabsTrigger } from "vuesho/ui/components/tabs";

// A port of `registry/tabs.component.tsx` of the Sanity integration of Fumadocs.

function renderBlocks(blocks: unknown[] | undefined, renderNode: NodeRenderer) {
  return (
    blocks?.map((node, index) =>
      renderNode({ node: node as TypedObject, index, isInline: false, renderNode }),
    ) ?? null
  );
}

const typeComponent = <V>(render: (props: PortableTextComponentProps<V>) => VNodeChild) =>
  ((props: PortableTextComponentProps<V>) => render(props)) as FunctionalComponent<
    PortableTextComponentProps<any>
  >;

export interface TabValue {
  _key?: string;
  _type: "tab";
  title?: string;
  body?: PortableTextBlock[];
}

export interface TabsValue {
  _type: "tabs";
  items?: TabValue[];
}

export const tabsComponents = {
  tab: typeComponent<TabValue>(({ value, renderNode }) => renderBlocks(value.body, renderNode)),
  tabs: typeComponent<TabsValue>(({ value, renderNode }) => {
    const items = value.items ?? [];
    if (items.length === 0) return null;
    return h(Tabs, null, () => [
      h(TabsList, null, () =>
        items.map((item, i) =>
          h(
            TabsTrigger,
            { key: item._key ?? i, value: item._key ?? i.toString() },
            () => item.title ?? `Tab ${i + 1}`,
          ),
        ),
      ),
      ...items.map((item, i) =>
        h(Tab, { key: item._key ?? i, value: item._key ?? i.toString() }, () =>
          renderBlocks(item.body, renderNode),
        ),
      ),
    ]);
  }),
};
