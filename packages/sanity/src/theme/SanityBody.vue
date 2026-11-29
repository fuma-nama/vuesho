<script setup lang="ts">
import { h, type FunctionalComponent, type PropType } from "vue";
import { Link } from "vuesho/client";
import {
  PortableText,
  mergeComponents,
  type PortableTextComponentProps,
  type PortableTextComponents,
  type PortableTextMarkComponent,
} from "@portabletext/vue";
import type { PortableTextBlock } from "@portabletext/types";
import type { HighlightedCode } from "vuesho/highlight";
import type { SanityBodyProps } from "@vuesho/sanity";
import { CodeBlock, Pre } from "vuesho/ui/components/codeblock";
import {
  accordionComponents,
  baseBlocks,
  baseComponents,
  baseMarks,
  filesComponents,
  stepsComponents,
  tabsComponents,
} from "../ui";
import { cn } from "cn";

/**
 * Renders the Portable Text of a Sanity page with the components of the Sanity registry of Fumadocs, and what the
 * plugin prepared on the server. The server highlights the code, an image comes from the Sanity CDN, and a mark of
 * `links`, like a reference to another document of the site, becomes a link of the app to its page unless its type has
 * a component. `components` replace those components of Portable Text.
 */
const props = defineProps({
  value: { type: Array as PropType<PortableTextBlock[]>, required: true },
  code: { type: Object as PropType<Record<string, HighlightedCode>>, default: () => ({}) },
  images: { type: Object as PropType<SanityBodyProps["images"]>, default: () => ({}) },
  links: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
  components: { type: Object as PropType<PortableTextComponents>, default: undefined },
});

type TypeProps<V> = PortableTextComponentProps<V>;

/** Renders the code that the server highlighted in a code block of the UI, or its plain lines. */
const code: FunctionalComponent<TypeProps<{ _key?: string; code?: string }>> = ({ value }) => {
  const highlighted = value._key ? props.code[value._key] : undefined;
  if (!highlighted) {
    const lines = (value.code ?? "").split("\n").map((line) => h("span", { class: "line" }, line));
    return h(CodeBlock, { class: "my-0" }, () => [h(Pre, null, () => [h("code", null, lines)])]);
  }
  const { class: preClass, ...pre } = highlighted.pre;
  return h(CodeBlock, { ...pre, class: cn("my-0", preClass) }, () => [
    h(Pre, null, () => [h("code", { ...highlighted.code, innerHTML: highlighted.html })]),
  ]);
};

const image: FunctionalComponent<TypeProps<{ _key?: string; alt?: string }>> = ({ value }) => {
  const found = value._key ? props.images[value._key] : undefined;
  if (!found) return null;

  return h("img", {
    src: found.src,
    alt: value.alt ?? "",
    width: found.width,
    height: found.height,
    loading: "lazy",
    decoding: "async",
  });
};

/** A mark that references a page of the site becomes a link to the page, or stays text when the server found none. */
const pageLink = ((markProps: { markKey?: string }, { slots }) => {
  const href = markProps.markKey === undefined ? undefined : props.links[markProps.markKey];
  return href ? h(Link, { href }, slots.default) : slots.default?.();
}) as PortableTextMarkComponent;

const defaults: PortableTextComponents = {
  block: baseBlocks,
  types: {
    ...baseComponents,
    ...tabsComponents,
    ...accordionComponents,
    ...filesComponents,
    ...stepsComponents,
    code: code as never,
    image: image as never,
  },
  marks: baseMarks,
};

function Body() {
  const components = props.components
    ? mergeComponents(defaults as never, props.components)
    : defaults;

  // The types of the marks of `links` that have no component of their own.
  const known: Record<string, unknown> = components.marks ?? {};
  const pageLinks: Record<string, PortableTextMarkComponent> = {};
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;

    const record = node as Record<string, unknown>;
    for (const def of (record.markDefs ?? []) as { _key?: unknown; _type?: unknown }[]) {
      const type = def._type;
      if (
        typeof def._key === "string" &&
        props.links[def._key] &&
        typeof type === "string" &&
        !known[type]
      ) {
        pageLinks[type] = pageLink;
      }
    }

    for (const key in record) {
      if (key !== "markDefs" && !key.startsWith("_")) visit(record[key]);
    }
  };
  visit(props.value);

  const marks = { ...pageLinks, ...components.marks };

  return h(PortableText, { value: props.value, components: { ...components, marks } });
}
</script>

<template>
  <Body />
</template>
