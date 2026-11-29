import { h, markRaw, toRaw, type Component, type VNodeChild } from "vue";
import type { TOCEntry, TOCTitleNode } from "../site/types";

type ComponentNode = Extract<TOCTitleNode, { type: "component" }>;

/** A name without a component renders its content, as Fumadocs renders a missing component. */
const Content: Component = (_, { slots }) => slots.default?.();

/** The components of the tables of contents of pages, by the nodes that name them. */
const ofPages = new WeakMap<ComponentNode, Component>();

/**
 * Gives the components of the table of contents of a page those of `components`, which the module of a compiled page
 * exports: its own imports and the components of the pages of its collection.
 */
export function setTocComponents(
  toc: readonly TOCEntry[],
  components: Readonly<Record<string, unknown>>,
): void {
  const visit = (nodes: readonly TOCTitleNode[]) => {
    for (const node of nodes) {
      if (typeof node === "string") continue;

      if (node.type === "component") {
        // A name like `Tabs.Tab` is a member of an export.
        let component: unknown = components;

        for (const part of node.name.split("."))
          component = (component as Record<string, unknown> | undefined)?.[part];

        ofPages.set(node, (component as Component | undefined) ?? Content);
      }

      visit(node.children);
    }
  };

  for (const { title } of toc) {
    if (typeof title !== "string") visit(title);
  }
}

const renderTitle = (nodes: TOCTitleNode[]): VNodeChild[] =>
  nodes.map((node) => {
    if (typeof node === "string") return node;

    if (node.type === "component") {
      const children = renderTitle(node.children);
      return h(ofPages.get(toRaw(node)) ?? Content, node.props, { default: () => children });
    }

    return h(node.type, renderTitle(node.children));
  });

/**
 * The entries of the table of contents of a page, like `page.toc`, as the table of contents of the UI takes them, like
 * `toc` of `TOCProvider`. A title with inline formatting, like code, or with a component becomes a component that
 * renders them, since the UI takes a title as a string or a component.
 */
export function toTocItems(
  toc: readonly TOCEntry[],
): (Omit<TOCEntry, "title"> & { title: string | Component })[] {
  return toc.map((item) => {
    if (typeof item.title === "string") return item as TOCEntry & { title: string };

    const nodes = item.title;
    return { ...item, title: markRaw(() => renderTitle(nodes)) };
  });
}
