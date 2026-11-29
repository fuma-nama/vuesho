<script setup lang="ts">
import { computed, h, provide } from "vue";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { useSlotParts } from "vuesho/ui/layouts/shared/client";
import { PageKey, type DocsPageParts, type DocsPageSlots } from "./context";
import type { DocsPageProps } from "./index";
import { Breadcrumb } from "./slots/breadcrumb";
import { Container } from "./slots/container";
import { Footer } from "./slots/footer";
import { TOC, TOCProvider } from "./slots/toc";

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<DocsPageProps>(), { full: false, toc: () => [] });
const pageSlots = defineSlots<DocsPageSlots>();
const options = computed(() => {
  const {
    full,
    tableOfContent: { enabled: tocEnabled = !full, single, ...tocProps } = {},
    breadcrumb: { enabled: breadcrumbEnabled = true, ...breadcrumb } = {},
    footer: { enabled: footerEnabled = true, ...footer } = {},
  } = props;

  return {
    tocEnabled,
    single,
    tocProps,
    breadcrumbEnabled,
    breadcrumb,
    footerEnabled,
    footer,
  };
});
const part = useSlotParts(pageSlots);
const slots = computed<DocsPageParts>(() => ({
  breadcrumb: part("breadcrumb", Breadcrumb),
  footer: part("footer", Footer),
  toc: {
    main: part("toc", TOC),
  },
  container: part("container", Container),
}));

provide(PageKey, {
  full: computed(() => props.full),
  slots,
});

// Rendered with `h()`, because `style` in the options names a variant, and `v-bind` in a template would read it as CSS.
const TocMain = () => {
  const { header, footer, ...rest } = options.value.tocProps;
  return h(slots.value.toc.main, rest, {
    ...(header && { header: () => h(RenderNode, { node: header }) }),
    ...(footer && { footer: () => h(RenderNode, { node: footer }) }),
  });
};
</script>

<template>
  <TOCProvider :single="options.single" :toc="options.tocEnabled ? toc : []">
    <component :is="TocMain" v-if="options.tocEnabled" />
    <component :is="slots.container" v-bind="$attrs">
      <template v-if="options.breadcrumbEnabled">
        <component :is="slots.breadcrumb" v-bind="options.breadcrumb" />
      </template>
      <slot />
      <template v-if="options.footerEnabled">
        <component :is="slots.footer" v-bind="options.footer" />
      </template>
    </component>
  </TOCProvider>
</template>
