import type { AnchorHTMLAttributes, HTMLAttributes } from "vue";

export { default as Cards } from "./Cards.vue";
export { default as Card } from "./Card.vue";

/**
 * `icon`, `title` and `description` also have slots of the same name, for content other than text. The other attributes
 * reach the link that `href` renders, or the `<div>` without it.
 */
export interface CardProps
  extends
    /* @vue-ignore */ Omit<HTMLAttributes, "title">,
    // `rel` is an attribute of every element in React, as RDFa, while Vue types it on a link only.
    /* @vue-ignore */ Pick<AnchorHTMLAttributes, "rel"> {
  class?: HTMLAttributes["class"];
  icon?: string;
  title?: string;
  description?: string;

  href?: string;
  external?: boolean;
}
