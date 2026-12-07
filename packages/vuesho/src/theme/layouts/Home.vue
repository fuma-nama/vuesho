<script lang="ts">
import type { HomeSlots } from "../../ui/layouts/home";
import type { PartSlots, ThemeSlotsOf } from "./layout-slots";

declare module "vuesho/client" {
  interface ThemeSlots extends ThemeSlotsOf<{}, PartSlots<HomeSlots, "layout">> {}
}
</script>

<script setup lang="ts" generic="Page extends ContentPage">
import {
  useLayoutProps,
  useWrappingSlot,
  type ContentPage,
  type SiteLayoutProps,
} from "vuesho/client";
import { HomeLayout, type HomeLayoutProps } from "../../ui/layouts/home";
import { useLayoutParts } from "./layout-slots";

// The classes of `DocsTitle`, `DocsDescription` and `DocsBody` are copied, since importing them would put them in a
// chunk that every page of the docs layout loads too.

/**
 * The home layout, with the navbar of the site. Given a `page`, it renders the page without a sidebar, and otherwise it
 * wraps its default slot, for landing pages, custom pages and views.
 */
const props = defineProps<{
  page?: Page;
  layoutProps?: Partial<SiteLayoutProps<HomeLayoutProps>>;
}>();
defineSlots<Pick<HomeSlots, "default"> & PartSlots<HomeSlots, "layout">>();
const PageContent = useWrappingSlot("page-content");
const layoutProps = useLayoutProps(HomeLayout, () => props.layoutProps);
const layoutParts = useLayoutParts("layout");
</script>

<template>
  <HomeLayout v-bind="layoutProps">
    <template v-for="(part, name) in layoutParts()" #[name]="slotProps">
      <component :is="part" v-bind="slotProps" />
    </template>
    <main
      v-if="page"
      :key="page.url"
      class="mx-auto flex w-full max-w-[900px] flex-col gap-4 px-4 py-12 md:px-6"
    >
      <h1 v-if="page.pageData.title" class="text-[1.75em] font-semibold">
        {{ page.pageData.title }}
      </h1>
      <p v-if="page.pageData.description" class="text-lg text-fd-muted-foreground">
        {{ page.pageData.description }}
      </p>
      <div class="prose flex-1">
        <PageContent>
          <component :is="page.Content" />
        </PageContent>
      </div>
    </main>
    <slot v-else />
  </HomeLayout>
</template>
