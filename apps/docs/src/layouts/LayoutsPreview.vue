<script setup lang="ts">
// A preview of each layout of the theme, rendered in the story frame of `/story/layouts` with the page tree of
// `preview-tree.ts`, as Fumadocs' docs preview their layouts.
import { computed } from "vue";
import { useLayoutProps, useRoute } from "vuesho/client";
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
import { frameUrl, pages, tree } from "./preview-tree";

const props = withDefaults(
  defineProps<{ layout?: "docs" | "notebook" | "glass" | "spacious" | "flux" | "home" }>(),
  { layout: "docs" },
);

const route = useRoute();
const page = computed(() => pages.find((item) => item.url === route.path));
// The title of the navbar leads to the first page of the preview, rather than the home page of the site.
const nav = { url: frameUrl };

// The parts of each layout of the docs family, which share their names, with the layout's props from the site.
const families = {
  docs: {
    ...docsPage,
    DocsLayout: docs.DocsLayout,
    props: useLayoutProps(docs.DocsLayout, { nav }),
  },
  notebook: {
    ...notebookPage,
    DocsLayout: notebook.DocsLayout,
    props: useLayoutProps(notebook.DocsLayout, {
      tabMode: "sidebar",
      nav: { ...nav, mode: "auto" },
    } as const),
  },
  glass: {
    ...glassPage,
    DocsLayout: glass.DocsLayout,
    props: useLayoutProps(glass.DocsLayout, { nav }),
  },
  spacious: {
    ...spaciousPage,
    DocsLayout: spacious.DocsLayout,
    props: useLayoutProps(spacious.DocsLayout, { nav }),
  },
  flux: {
    ...fluxPage,
    DocsLayout: flux.DocsLayout,
    props: useLayoutProps(flux.DocsLayout, { nav }),
  },
};
const family = computed(() => (props.layout === "home" ? undefined : families[props.layout]));

const featured = pages.slice(0, 3);
const homeProps = useLayoutProps(HomeLayout, {
  nav: { ...nav, transparentMode: "top" as const },
  links: featured.map((item) => ({ text: item.name, url: item.url })),
});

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
      <component :is="family.DocsTitle"><RenderNode :node="page?.name" /></component>
      <component :is="family.DocsDescription">{{ page?.description }}</component>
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
