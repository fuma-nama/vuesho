import { type FunctionalComponent, type VNodeChild, h } from "vue";
import type {
  NodeRenderer,
  PortableTextBlockComponent,
  PortableTextComponentProps,
  PortableTextMarkComponent,
} from "@portabletext/vue";
import type { PortableTextBlock, TypedObject } from "@portabletext/types";
import { Link } from "vuesho/client";
import { Callout, type CalloutType } from "vuesho/ui/components/callout";
import { Card, Cards } from "vuesho/ui/components/card";
import { DynamicCodeBlock } from "vuesho/ui/components/dynamic-codeblock";
import { Heading } from "vuesho/ui/components/heading";

// A port of `registry/base.component.tsx` of the Sanity integration of Fumadocs.

function renderInlines(blocks: unknown[] | undefined, renderNode: NodeRenderer) {
  return blocks?.map((node, index) =>
    renderNode({ node: node as TypedObject, index, isInline: true, renderNode }),
  );
}

function renderBlocks(blocks: unknown[] | undefined, renderNode: NodeRenderer) {
  return blocks?.map((node, index) =>
    renderNode({ node: node as TypedObject, index, isInline: false, renderNode }),
  );
}

const typeComponent = <V>(render: (props: PortableTextComponentProps<V>) => VNodeChild) =>
  ((props: PortableTextComponentProps<V>) => render(props)) as FunctionalComponent<
    PortableTextComponentProps<any>
  >;

const baseHeading: FunctionalComponent<{ value: PortableTextBlock }> = (props, { slots }) =>
  h(Heading, { id: props.value._key, as: props.value.style as "h1" }, slots.default);

export const baseBlocks: Record<
  "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "normal",
  PortableTextBlockComponent
> = {
  normal: ((props: { isInline?: boolean }, { slots }) =>
    props.isInline
      ? h("span", null, slots.default?.())
      : h("p", null, slots.default?.())) as PortableTextBlockComponent,
  h1: baseHeading as PortableTextBlockComponent,
  h2: baseHeading as PortableTextBlockComponent,
  h3: baseHeading as PortableTextBlockComponent,
  h4: baseHeading as PortableTextBlockComponent,
  h5: baseHeading as PortableTextBlockComponent,
  h6: baseHeading as PortableTextBlockComponent,
};

export interface CodeValue {
  _type: "code";
  _key?: string;
  language?: string;
  code?: string;
}

export interface CalloutValue {
  _type: "callout";
  title?: PortableTextBlock[];
  body?: PortableTextBlock[];
  type?: CalloutType;
}

export interface CardsValue {
  _type: "cards";
  items?: CardValue[];
}

export interface CardValue {
  _type: "card";
  _key?: string;
  title?: PortableTextBlock[];
  body?: PortableTextBlock[];
  url?: string;
}

export const baseComponents = {
  code: typeComponent<CodeValue>(({ value }) =>
    h(DynamicCodeBlock, { lang: value.language ?? "text", code: value.code ?? "" }),
  ),
  callout: typeComponent<CalloutValue>(({ value, renderNode }) =>
    h(
      Callout,
      { type: value.type },
      {
        ...(value.title && { title: () => renderInlines(value.title, renderNode) }),
        default: () => renderBlocks(value.body, renderNode),
      },
    ),
  ),
  cards: typeComponent<CardsValue>(({ value, renderNode }) =>
    h(Cards, null, () =>
      value.items?.map((item, i) =>
        h(
          Card,
          { key: item._key ?? i, href: item.url },
          {
            ...(item.title && { title: () => renderInlines(item.title, renderNode) }),
            default: () => renderBlocks(item.body, renderNode),
          },
        ),
      ),
    ),
  ),
  card: typeComponent<CardValue>(({ value, renderNode }) =>
    h(
      Card,
      { href: value.url },
      {
        ...(value.title && { title: () => renderInlines(value.title, renderNode) }),
        default: () => renderBlocks(value.body, renderNode),
      },
    ),
  ),
};

export const baseMarks: { links: PortableTextMarkComponent } = {
  links: ((props: { value?: { href?: string } }, { slots }) =>
    h(Link, { href: props.value?.href }, slots.default)) as PortableTextMarkComponent,
};
