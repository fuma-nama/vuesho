import type { Component, HTMLAttributes } from "vue";
import type { TOCItemType } from "vuesho/ui/toc";
import type { BreadcrumbProps } from "./slots/breadcrumb";
import type { FooterProps } from "./slots/footer";
import type { TOCProps, TOCProviderProps } from "./slots/toc";

export { type DocsPageSlots, useDocsPage } from "./context";
export { default as DocsPage } from "./DocsPage.vue";
export { default as EditOnGitHub } from "./EditOnGitHub.vue";
export { default as DocsBody } from "./DocsBody.vue";
export { default as DocsDescription } from "./DocsDescription.vue";
export { default as DocsTitle } from "./DocsTitle.vue";
export { default as PageLastUpdate } from "./PageLastUpdate.vue";

/** The attributes of an `<article>` reach the container. */
export interface DocsPageProps extends /* @vue-ignore */ HTMLAttributes {
  toc?: TOCItemType[];

  /**
   * Extends the page to fill all the available space.
   *
   * @defaultValue false
   */
  full?: boolean | undefined;

  footer?: FooterOptions;
  breadcrumb?: BreadcrumbOptions;
  tableOfContent?: TableOfContentOptions;
}

type TableOfContentOptions = Pick<TOCProviderProps, "single"> &
  TOCProps & {
    enabled?: boolean;
    /** Custom content in the TOC container, before the main TOC. */
    header?: string | Component;
    /** Custom content in the TOC container, after the main TOC. */
    footer?: string | Component;
  };

interface BreadcrumbOptions extends BreadcrumbProps {
  enabled?: boolean;
}

interface FooterOptions extends FooterProps {
  enabled?: boolean;
}

export { type FooterProps, Footer as PageFooter } from "./slots/footer";
export { type BreadcrumbProps, Breadcrumb as PageBreadcrumb } from "./slots/breadcrumb";
export { MarkdownCopyButton, ViewOptionsPopover } from "vuesho/ui/layouts/docs/page";
