<script setup lang="ts">
import { computed, h, provide, type Component } from "vue";
import { RenderNode } from "../../shared";
import { useSlotParts } from "../../shared/client";
import { PageKey, type DocsPageParts, type DocsPageSlots } from "./context";
import type { DocsPageProps } from "./index";
import { Breadcrumb } from "./slots/breadcrumb";
import { Container } from "./slots/container";
import { Footer } from "./slots/footer";
import { TOC, TOCPopover, TOCProvider } from "./slots/toc";

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<DocsPageProps>(), { full: false, toc: () => [] });
const slots = defineSlots<DocsPageSlots>();
const options = computed(() => {
  const {
    full,
    tableOfContent: { enabled: tocEnabled = !full, single, ...tocProps } = {},
    tableOfContentPopover: { enabled: tocPopoverEnabled, ...tocPopoverProps } = {},
    breadcrumb: { enabled: breadcrumbEnabled = true, ...breadcrumb } = {},
    footer: { enabled: footerEnabled = true, ...footer } = {},
    toc,
  } = props;

  return {
    tocEnabled,
    single,
    tocProps,
    tocPopoverEnabled:
      tocPopoverEnabled ??
      Boolean(toc.length > 0 || tocPopoverProps.header || tocPopoverProps.footer),
    tocPopoverProps,
    breadcrumbEnabled,
    breadcrumb,
    footerEnabled,
    footer,
  };
});
const part = useSlotParts(slots);
const parts = computed<DocsPageParts>(() => ({
  breadcrumb: part("breadcrumb", Breadcrumb),
  footer: part("footer", Footer),
  toc: {
    main: part("toc", TOC),
    popover: part("toc-popover", TOCPopover),
  },
  container: part("container", Container),
}));

provide(PageKey, {
  full: computed(() => props.full),
  slots: parts,
});

// Rendered with `h()`, because `style` in the options names a variant, and `v-bind` in a template would read it as CSS.
function renderToc(
  component: Component,
  { header, footer, ...rest }: { header?: string | Component; footer?: string | Component },
) {
  return h(component, rest, {
    ...(header && { header: () => h(RenderNode, { node: header }) }),
    ...(footer && { footer: () => h(RenderNode, { node: footer }) }),
  });
}

const TocPopover = () => renderToc(parts.value.toc.popover, options.value.tocPopoverProps);
const TocMain = () => renderToc(parts.value.toc.main, options.value.tocProps);
</script>

<template>
  <TOCProvider
    :single="options.single"
    :toc="options.tocEnabled || options.tocPopoverEnabled ? toc : []"
  >
    <component :is="TocPopover" v-if="options.tocPopoverEnabled" />
    <component :is="parts.container" v-bind="$attrs">
      <template v-if="options.breadcrumbEnabled">
        <component :is="parts.breadcrumb" v-bind="options.breadcrumb" />
      </template>
      <slot />
      <template v-if="options.footerEnabled">
        <component :is="parts.footer" v-bind="options.footer" />
      </template>
    </component>
    <component :is="TocMain" v-if="options.tocEnabled" />
  </TOCProvider>
</template>
