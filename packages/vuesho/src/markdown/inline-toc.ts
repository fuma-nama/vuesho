import { computed, defineComponent, h, type PropType } from "vue";
import { usePage } from "vuesho/client";
import { toTocItems } from "vuesho/internal";
import { InlineTOC, type InlineTocProps } from "../ui/components/inline-toc";
import type { TOCItemType } from "../ui/toc";

/**
 * The inline table of contents of Fumadocs UI. It shows the table of contents of the current content page, unless it
 * is given `items`.
 */
export default defineComponent(
  (props: Omit<InlineTocProps, "items"> & { items?: TOCItemType[] }, { attrs, slots }) => {
    const page = usePage();
    const items = computed(() => {
      if (props.items) return props.items;
      return page.value?.kind === "content" ? toTocItems(page.value.toc) : [];
    });

    return () => h(InlineTOC, { ...attrs, items: items.value }, slots);
  },
  { name: "InlineTOC", inheritAttrs: false, props: { items: Array as PropType<TOCItemType[]> } },
);
