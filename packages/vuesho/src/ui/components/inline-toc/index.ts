import type { HTMLAttributes } from "vue";
import type { TOCItemType } from "../../toc";
import type { CollapsibleProps } from "../ui/collapsible";

export { default as InlineTOC } from "./InlineTOC.vue";

// `as` is the prop of Reka UI's primitive, which `motion-v` also adds to `HTMLAttributes` by augmenting Vue's types.
export interface InlineTocProps
  extends /* @vue-ignore */ CollapsibleProps, /* @vue-ignore */ Omit<HTMLAttributes, "as"> {
  class?: HTMLAttributes["class"];
  items: TOCItemType[];
}
