import type { HTMLAttributes } from "vue";
import type { TOCItemType } from "../../toc";
import type { CollapsibleProps } from "../ui/collapsible";

export { default as InlineTOC } from "./InlineTOC.vue";

export interface InlineTocProps
  extends /* @vue-ignore */ CollapsibleProps, /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes["class"];
  items: TOCItemType[];
}
