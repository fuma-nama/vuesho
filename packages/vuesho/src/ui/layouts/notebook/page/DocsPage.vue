<script setup lang="ts">
import { computed, h, provide, toRef, type Component, type FunctionalComponent } from "vue";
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
    toc,
    tableOfContent: {
      enabled: tocEnabled = !full,
      single,
      header: tocHeader,
      footer: tocFooter,
      ...tocProps
    } = {},
    tableOfContentPopover: {
      enabled: tocPopoverEnabled = Boolean(
        toc.length > 0 ||
        props.tableOfContentPopover?.header ||
        props.tableOfContentPopover?.footer,
      ),
      header: tocPopoverHeader,
      footer: tocPopoverFooter,
      ...tocPopoverProps
    } = {},
    breadcrumb: { enabled: breadcrumbEnabled = true, ...breadcrumb } = {},
    footer: { enabled: footerEnabled = true, ...footer } = {},
  } = props;

  return {
    toc: {
      enabled: tocEnabled,
      single,
      header: tocHeader,
      footer: tocFooter,
      props: tocProps,
    },
    tocPopover: {
      enabled: tocPopoverEnabled,
      header: tocPopoverHeader,
      footer: tocPopoverFooter,
      props: tocPopoverProps,
    },
    breadcrumb: { enabled: breadcrumbEnabled, props: breadcrumb },
    footer: { enabled: footerEnabled, props: footer },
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

// Renders the TOC slots with `h()`, which passes their `style` prop as it is. A template would merge the props of a
// `v-if` branch with its `key`, and would parse a `style` as CSS.
const RenderSlot: FunctionalComponent<{ component: Component; props: object }> = (
  { component, props },
  { slots },
) => h(component, props, slots);
RenderSlot.props = ["component", "props"];

provide(PageKey, {
  full: toRef(props, "full"),
  slots: parts,
});
</script>

<template>
  <TOCProvider
    :single="options.toc.single"
    :toc="options.toc.enabled || options.tocPopover.enabled ? toc : []"
  >
    <template v-if="options.tocPopover.enabled">
      <RenderSlot :component="parts.toc.popover" :props="options.tocPopover.props">
        <template v-if="options.tocPopover.header" #header>
          <RenderNode :node="options.tocPopover.header" />
        </template>
        <template v-if="options.tocPopover.footer" #footer>
          <RenderNode :node="options.tocPopover.footer" />
        </template>
      </RenderSlot>
    </template>
    <component :is="parts.container" v-bind="$attrs">
      <template v-if="options.breadcrumb.enabled">
        <component :is="parts.breadcrumb" v-bind="options.breadcrumb.props" />
      </template>
      <slot />
      <template v-if="options.footer.enabled">
        <component :is="parts.footer" v-bind="options.footer.props" />
      </template>
    </component>
    <template v-if="options.toc.enabled">
      <RenderSlot :component="parts.toc.main" :props="options.toc.props">
        <template v-if="options.toc.header" #header>
          <RenderNode :node="options.toc.header" />
        </template>
        <template v-if="options.toc.footer" #footer>
          <RenderNode :node="options.toc.footer" />
        </template>
      </RenderSlot>
    </template>
  </TOCProvider>
</template>
