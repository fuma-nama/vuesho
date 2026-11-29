<script setup lang="ts">
// A preview of each layout of the theme, rendered in the story frame of `/story/layouts` with this site's page tree,
// as Fumadocs' docs preview their layouts.
import { computed } from "vue";
import { useLayoutProps, usePageTree } from "vuesho/client";
import { flattenTree } from "vuesho/page-tree";
import { Card, Cards } from "vuesho/ui/components/card";
import type { TOCItemType } from "vuesho/ui/toc";
import { HomeLayout } from "vuesho/ui/layouts/home";
import { RenderNode } from "vuesho/ui/layouts/shared";
import * as docs from "vuesho/ui/layouts/docs";
import * as docsPage from "vuesho/ui/layouts/docs/page";
import * as flux from "@vuesho/flux/ui/layouts/flux";
import * as fluxPage from "@vuesho/flux/ui/layouts/flux/page";
import * as glass from "vuesho/ui/layouts/glass";
import * as glassPage from "vuesho/ui/layouts/glass/page";
import * as notebook from "vuesho/ui/layouts/notebook";
import * as notebookPage from "vuesho/ui/layouts/notebook/page";
import * as spacious from "vuesho/ui/layouts/spacious";
import * as spaciousPage from "vuesho/ui/layouts/spacious/page";

const props = withDefaults(
  defineProps<{ layout?: "docs" | "notebook" | "glass" | "spacious" | "flux" | "home" }>(),
  { layout: "docs" },
);

const tree = usePageTree();

// The parts of each layout of the docs family, which share their names, with the layout's props from the site.
const families = {
  docs: { ...docsPage, DocsLayout: docs.DocsLayout, props: useLayoutProps(docs.DocsLayout) },
  notebook: {
    ...notebookPage,
    DocsLayout: notebook.DocsLayout,
    props: useLayoutProps(notebook.DocsLayout, {
      tabMode: "sidebar",
      nav: { mode: "auto" },
    } as const),
  },
  glass: { ...glassPage, DocsLayout: glass.DocsLayout, props: useLayoutProps(glass.DocsLayout) },
  spacious: {
    ...spaciousPage,
    DocsLayout: spacious.DocsLayout,
    props: useLayoutProps(spacious.DocsLayout),
  },
  flux: { ...fluxPage, DocsLayout: flux.DocsLayout, props: useLayoutProps(flux.DocsLayout) },
};
const family = computed(() => (props.layout === "home" ? undefined : families[props.layout]));

const featured = computed(() =>
  flattenTree(tree.value.children)
    .filter((item) => !item.external)
    .slice(0, 3),
);
const homeProps = useLayoutProps(HomeLayout, () => ({
  nav: { transparentMode: "top" as const },
  links: featured.value.map((item) => ({ text: item.name, url: item.url })),
}));

const toc: TOCItemType[] = [
  { title: "What a layout wraps", url: "#what-a-layout-wraps", depth: 2 },
  { title: "The page column", url: "#the-page-column", depth: 2 },
  { title: "Headings on this page", url: "#headings-on-this-page", depth: 3 },
];
</script>

<template>
  <component
    v-if="family"
    :is="family.DocsLayout"
    :key="layout"
    :tree="tree"
    v-bind="family.props.value"
  >
    <component :is="family.DocsPage" :toc="toc">
      <component :is="family.DocsTitle">Layouts</component>
      <component :is="family.DocsDescription">
        How a page sits beside the sidebar and the table of contents.
      </component>
      <component :is="family.DocsBody">
        <p>
          A layout wraps this column with the sidebar and the navbar. The article is the title, the
          headings, and these paragraphs.
        </p>
        <h2 id="what-a-layout-wraps">What a layout wraps</h2>
        <p>
          The sidebar lists the pages of the site. This column is one page, with its own title and
          body.
        </p>
        <h2 id="the-page-column">The page column</h2>
        <p>
          Headings in the body are listed in the table of contents, so a reader can jump to a
          section.
        </p>
        <h3 id="headings-on-this-page">Headings on this page</h3>
        <p>A smaller heading is nested under the section it belongs to.</p>
      </component>
    </component>
  </component>
  <HomeLayout v-else v-bind="homeProps">
    <main
      class="mx-auto flex w-full max-w-(--fd-layout-width) flex-col items-center gap-6 px-4 py-16 text-center"
    >
      <h1 class="text-3xl font-semibold">Build documentation with Vue</h1>
      <p class="max-w-xl text-fd-muted-foreground">
        A navbar and no sidebar, for a landing page or a standalone route.
      </p>
      <Cards class="w-full text-start">
        <Card
          v-for="item in featured"
          :key="item.url"
          :href="item.url"
          :description="item.description"
        >
          <template #title><RenderNode :node="item.name" /></template>
        </Card>
      </Cards>
    </main>
  </HomeLayout>
</template>
