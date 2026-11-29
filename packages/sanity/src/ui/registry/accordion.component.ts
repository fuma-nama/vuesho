import { type FunctionalComponent, type VNodeChild, h } from "vue";
import type { NodeRenderer, PortableTextComponentProps } from "@portabletext/vue";
import type { PortableTextBlock, TypedObject } from "@portabletext/types";
import { Accordion, Accordions } from "vuesho/ui/components/accordion";

// A port of `registry/accordion.component.tsx` of the Sanity integration of Fumadocs.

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

export interface AccordionValue {
  _key?: string;
  _type: "accordion";
  title?: PortableTextBlock[];
  id?: string;
  value?: string;
  body?: PortableTextBlock[];
}

export interface AccordionsValue {
  _type: "accordions";
  type?: "single" | "multiple";
  items?: AccordionValue[];
}

const accordion = (item: AccordionValue, renderNode: NodeRenderer) =>
  h(
    Accordion,
    { key: item._key, id: item.id, value: item.value ?? item._key },
    {
      ...(item.title && { title: () => renderBlocks(item.title, renderNode) }),
      default: () => renderBlocks(item.body, renderNode),
    },
  );

export const accordionComponents = {
  accordion: typeComponent<AccordionValue>(({ value, renderNode }) =>
    h(Accordions, { multiple: false }, () => [accordion(value, renderNode)]),
  ),
  accordions: typeComponent<AccordionsValue>(({ value, renderNode }) =>
    h(Accordions, { multiple: value.type === "multiple" }, () =>
      value.items?.map((item) => accordion(item, renderNode)),
    ),
  ),
};
