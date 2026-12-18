import { defineComponent, h, type SetupContext, type SlotsType, type VNode } from "vue";
import type { ContentPage, SiteLayoutProps } from "vuesho/client";
import DocsFamilyLayout from "./DocsFamilyLayout.vue";
import type { LayoutParts } from "./layout-slots";

type DocsFamilyProps = InstanceType<typeof DocsFamilyLayout>["$props"];

/**
 * A layout of the docs family, typed as `@vue/content-mapper` types a generic component of a single-file component, so it
 * fits any content page, which `layouts` of a theme give it, and its slots are those of its parts.
 */
export type DocsFamilyLayoutOf<LayoutProps, PageProps, Slots extends Record<string, any>> = <
  Page extends ContentPage,
>(
  props: {
    page: Page;
    layoutProps?: Partial<SiteLayoutProps<LayoutProps>>;
    pageProps?: Partial<Omit<PageProps, "toc">>;
  },
  ctx?: Pick<SetupContext<{}, SlotsType<Slots>>, "slots" | "attrs" | "emit">,
) => VNode;

/** The options of a layout of the docs family, besides the components of its UI. */
export interface DocsFamilyOptions {
  /** Whether the sidebar of the layout has a banner and a footer. @defaultValue false */
  sidebarSlots?: boolean;
  /** The parts of the layout that the layouts of `vuesho/layouts` don't have, which a site replaces by these names. */
  parts?: LayoutParts;
}

/**
 * A layout of the docs family, as `createDocs()` of Fumapress makes its five layouts, from the components of its UI. The
 * layout renders a content page. `layoutProps` win over `ui.layoutProps` of the config, and `pageProps` win over the
 * page data. Both can hold components and functions.
 */
export function createDocsFamilyLayout<LayoutProps, PageProps, Slots extends Record<string, any>>(
  ui: DocsFamilyProps["ui"],
  { sidebarSlots = false, parts }: DocsFamilyOptions = {},
): DocsFamilyLayoutOf<LayoutProps, PageProps, Slots> {
  const layout = defineComponent(
    (props: Parameters<DocsFamilyLayoutOf<LayoutProps, PageProps, Slots>>[0], { slots }) =>
      () =>
        h(DocsFamilyLayout, { ...props, ui, sidebarSlots, parts }, slots),
    { name: "DocsFamilyLayout", props: ["page", "layoutProps", "pageProps"] },
  );
  return layout as unknown as DocsFamilyLayoutOf<LayoutProps, PageProps, Slots>;
}
