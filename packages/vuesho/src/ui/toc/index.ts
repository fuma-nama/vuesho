import type { AnchorHTMLAttributes, Component, ComputedRef } from "vue";
import { useObserverValue } from "./observer";

export { default as AnchorProvider } from "./AnchorProvider.vue";
export { default as ScrollProvider } from "./ScrollProvider.vue";
export { default as TOCItem } from "./TOCItem.vue";

export interface TOCItemType {
  title: string | Component;
  url: string;
  depth: number;
  /** The step number of a heading marked with `[step]`. */
  _step?: number;
}

export type TableOfContents = TOCItemType[];

export interface TOCItemInfo {
  id: string;
  active: boolean;
  /** The last time the item was updated. */
  t: number;
  /** The item is active but not in the viewport. */
  fallback: boolean;
  original: TOCItemType;
}

export interface AnchorProviderProps {
  toc: TOCItemType[];
  /**
   * Allows at most one active item.
   *
   * @defaultValue false
   */
  single?: boolean;
}

export interface ScrollProviderProps {
  /**
   * Scrolls the active item into view inside this container. It takes the element, as a template ref gives it in a
   * template.
   */
  containerRef: HTMLElement | null | undefined;
}

export interface TOCItemProps extends /* @vue-ignore */ AnchorHTMLAttributes {
  href?: string;
  autoScroll?: boolean;
}

/** Returns the id of the current heading. */
export function useActiveAnchor(): ComputedRef<string | undefined> {
  return useObserverValue((observer) => observer.activeAnchor);
}

/** Returns the ids of the visible anchors. */
export function useActiveAnchors(): ComputedRef<string[]> {
  return useObserverValue((observer) => observer.activeAnchors);
}

export function useItems(): ComputedRef<TOCItemInfo[]> {
  return useObserverValue((observer) => observer.items);
}
