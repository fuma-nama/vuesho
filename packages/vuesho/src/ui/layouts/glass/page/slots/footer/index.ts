import type { HTMLAttributes } from "vue";
import type * as PageTree from "vuesho/page-tree";

export { default as Footer } from "./Footer.vue";

type Item = Pick<PageTree.Item, "name" | "description" | "url">;

/** The other attributes reach the `<div>`. The default slot renders after it. */
export interface FooterProps extends /* @vue-ignore */ HTMLAttributes {
  class?: HTMLAttributes["class"];
  /** The previous and next pages to link to. */
  items?: {
    previous?: Item;
    next?: Item;
  };
}
