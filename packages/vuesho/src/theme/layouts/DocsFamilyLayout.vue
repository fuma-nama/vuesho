<script setup lang="ts">
import { computed, type Component } from "vue";
import { useLayoutProps, usePageTree, useWrappingSlot, type ContentPage } from "vuesho/client";
import { toTocItems } from "vuesho/internal";
import { MarkdownCopyButton, ViewOptionsPopover } from "../../ui/layouts/shared/page-actions";
import { readOptionNode, useLayoutParts, useLayoutSlots, type LayoutParts } from "./layout-slots";

/**
 * Renders a content page in a layout of the docs family, like docs, notebook, glass and spacious, whose components the
 * layout gives as `ui`. `layoutProps` win over `ui.layoutProps` of the config, and `pageProps` win over the page
 * data.
 */
const props = defineProps<{
  page: ContentPage;
  layoutProps?: object;
  pageProps?: object;
  ui: {
    DocsLayout: Component;
    DocsPage: Component;
    DocsTitle: Component;
    DocsDescription: Component;
    DocsBody: Component;
    PageLastUpdate: Component;
  };
  /** Whether the sidebar of the layout has a banner and a footer. */
  sidebarSlots?: boolean;
  /** The parts of the layout that the layouts of `vuesho/layouts` don't have. */
  parts?: LayoutParts;
}>();
// The content of the page, inside the components of the slot `page-content`.
const PageContent = useWrappingSlot("page-content");
// A theme can pass another tree in `layoutProps`, like `selectTreeRoot(usePageTree().value, "docs")`.
const tree = usePageTree();
const layoutProps = useLayoutProps(props.ui.DocsLayout, () => props.layoutProps);
const toc = computed(() => toTocItems(props.page.toc));
const slot = useLayoutSlots();
const sidebarBanner = slot("sidebar-banner", () =>
  readOptionNode(props.layoutProps, "sidebar", "banner"),
);
const sidebarFooter = slot("sidebar-footer", () =>
  readOptionNode(props.layoutProps, "sidebar", "footer"),
);
const tocHeader = slot("toc-header", () =>
  readOptionNode(props.pageProps, "tableOfContent", "header"),
);
const tocFooter = slot("toc-footer", () =>
  readOptionNode(props.pageProps, "tableOfContent", "footer"),
);
// The page actions go under the description, where Fumapress places them.
const pageActions = slot("page-actions");
const pageBottom = slot("page-bottom");
const layoutParts = useLayoutParts("layout", props.parts);
const pageParts = useLayoutParts("page", props.parts);
const getSidebarProps = () =>
  props.sidebarSlots && {
    sidebar: {
      ...Reflect.get(layoutProps.value, "sidebar"),
      banner: sidebarBanner(),
      footer: sidebarFooter(),
    },
  };
const getTableOfContentProps = () => ({
  ...(props.pageProps && Reflect.get(props.pageProps, "tableOfContent")),
  header: tocHeader(),
  footer: tocFooter(),
});
</script>

<template>
  <component :is="ui.DocsLayout" :tree="tree" v-bind="{ ...layoutProps, ...getSidebarProps() }">
    <template v-for="(part, name) in layoutParts()" #[name]="slotProps">
      <component :is="part" v-bind="slotProps" />
    </template>
    <component
      :is="ui.DocsPage"
      :key="page.url"
      :toc="toc"
      :full="page.pageData.full"
      v-bind="pageProps"
      :table-of-content="getTableOfContentProps()"
    >
      <template v-for="(part, name) in pageParts()" #[name]="slotProps">
        <component :is="part" v-bind="slotProps" />
      </template>
      <component :is="ui.DocsTitle">{{ page.pageData.title }}</component>
      <component :is="ui.DocsDescription" v-if="page.pageData.description" class="mb-0">{{
        page.pageData.description
      }}</component>
      <div class="flex flex-row gap-2 items-center border-b pt-2 pb-6">
        <MarkdownCopyButton
          v-if="page.pageData.markdownUrl"
          :markdown-url="page.pageData.markdownUrl"
        />
        <ViewOptionsPopover
          :markdown-url="page.pageData.markdownUrl"
          :github-url="page.pageData.githubUrl"
        />
        <component :is="pageActions()" v-if="pageActions()" />
      </div>
      <component :is="ui.DocsBody">
        <PageContent>
          <component :is="page.Content" />
        </PageContent>
      </component>
      <component
        :is="ui.PageLastUpdate"
        v-if="page.pageData.lastModified"
        :date="new Date(page.pageData.lastModified)"
      />
      <component :is="pageBottom()" v-if="pageBottom()" />
    </component>
  </component>
</template>
