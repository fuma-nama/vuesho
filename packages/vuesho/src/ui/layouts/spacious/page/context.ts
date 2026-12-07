import {
  inject,
  type Component,
  type InjectionKey,
  type Ref,
  type VNode,
  type VNodeChild,
} from "vue";
import type { BreadcrumbProps } from "./slots/breadcrumb";
import type { FooterProps } from "./slots/footer";
import type { TOCDropdownProps, TOCPopoverProps, TOCProps } from "./slots/toc";

/** The content a table of contents receives before and after its items. */
type TOCContent = { header?: VNode; footer?: VNode };

/** The slots of the page. The content is the default slot, and each other slot replaces a part. */
export interface DocsPageSlots {
  default?: () => VNodeChild;
  /** The table of contents. */
  toc?: (props: TOCProps & TOCContent) => VNodeChild;
  /** The table of contents on small screens. */
  "toc-popover"?: (props: TOCPopoverProps & TOCContent) => VNodeChild;
  /** The menu of the headings in the header of the page. */
  "toc-dropdown"?: (props: TOCDropdownProps & TOCContent) => VNodeChild;
  /** The links to the previous and next pages. */
  footer?: (props: FooterProps) => VNodeChild;
  breadcrumb?: (props: BreadcrumbProps) => VNodeChild;
}

/** The parts of the page. Each renders its slot, or the part of Fumadocs UI. */
export interface DocsPageParts {
  toc: {
    main: Component;
    popover: Component;
    dropdown: Component;
  };
  footer: Component;
  breadcrumb: Component;
}

export interface PageContext {
  full: Readonly<Ref<boolean>>;
  slots: Readonly<Ref<DocsPageParts>>;
}

export const PageKey: InjectionKey<PageContext> = Symbol.for("fd-spacious-page");

export function useDocsPage(): PageContext {
  const context = inject(PageKey, null);
  if (!context) {
    throw new Error(
      "Please use page components under <DocsPage /> (`vuesho/ui/layouts/spacious/page`).",
    );
  }
  return context;
}
