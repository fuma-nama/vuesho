import type { HTMLAttributes } from "vue";
// A named import, because Vue's compiler doesn't resolve a type through a namespace import.
import type { TOCProviderProps as BaseTOCProviderProps } from "../../../../../components/toc";

export { default as TOCProvider } from "./TOCProvider.vue";
export { default as TOC } from "./TOC.vue";

export type TOCProviderProps = BaseTOCProviderProps;

/** The slots `header` and `footer` add custom content to the TOC container, before and after the main TOC. */
export interface TOCProps {
  container?: HTMLAttributes;
}
