<script setup lang="ts">
import { computed, provide } from "vue";
import { TreeContextProvider } from "../../contexts/tree";
import { cn } from "cn";
import { getLayoutTabs, RenderNode, useLinkItems } from "../shared";
import { AIChatPanel, SkipToContent, useSlotParts } from "../shared/client";
import { LayoutKey, useBaseSlots } from "./context";
import type { DocsLayoutProps, DocsParts, DocsSlots } from "./index";
import { HeaderActions } from "./slots/actions";
import { Header } from "./slots/header";
import { Sidebar, SidebarDrawer, SidebarProvider } from "./slots/sidebar";

const props = withDefaults(defineProps<DocsLayoutProps>(), {
  // Vue casts an absent boolean prop to `false`, so a default of `undefined` keeps it absent.
  tabs: undefined,
});
const layoutSlots = defineSlots<DocsSlots>();
const part = useSlotParts(layoutSlots);
const linkItems = useLinkItems(() => props);
const { baseSlots, baseProps } = useBaseSlots(() => props, part);
const tabs = computed(() => {
  const { tree, tabs: tabsOptions } = props;

  if (Array.isArray(tabsOptions)) return tabsOptions;
  if (tabsOptions === false) return [];
  return getLayoutTabs(tree, { transform: (option) => option, ...tabsOptions });
});

const slots = computed<DocsParts>(() => ({
  ...baseSlots.value,
  header: part("header", Header),
  actions: part("actions", HeaderActions),
  sidebar: {
    main: part("sidebar", Sidebar),
    drawer: part("sidebar-drawer", SidebarDrawer),
  },
}));

provide(LayoutKey, {
  props: computed(() => ({ tabs: tabs.value, aiChat: props.aiChat, ...baseProps.value })),
  slots,
  navItems: computed(() => linkItems.value.navItems),
  menuItems: computed(() => linkItems.value.menuItems),
});

const style = {
  gridTemplate: `"sidebar header right" auto
"sidebar toc-popover right" var(--fd-toc-popover-height, 0px)
"sidebar main right" 1fr / var(--fd-sidebar-col) minmax(0, 1fr) auto`,
};
const aiChatClass = computed(() =>
  cn(
    "[grid-area:right] xl:sticky xl:top-[calc(var(--fd-banner-height,0px)+--spacing(2))] xl:h-[calc(var(--fd-layout-height)---spacing(4))] xl:rounded-2xl xl:border xl:bg-fd-background xl:shadow-sm",
    props.aiChat?.open && "xl:me-2",
  ),
);
</script>

<template>
  <TreeContextProvider :tree="tree">
    <SidebarProvider v-bind="sidebar">
      <!-- Like in the docs layouts, the page is visible from `--fd-docs-row-3` to `--fd-docs-height`. -->
      <div
        id="fd-spacious-layout"
        class="relative grid min-h-(--fd-layout-height) bg-fd-card transition-[grid-template-columns] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none [--fd-layout-height:calc(100dvh-var(--fd-banner-height,0px))] [--fd-header-height:--spacing(14)] [--fd-page-width:760px] [--fd-sidebar-width:0px] [--fd-sidebar-col:var(--fd-sidebar-width)] [--fd-toc-width:0px] max-md:[--fd-docs-row-3:calc(var(--fd-banner-height,0px)+var(--fd-header-height)+var(--fd-toc-popover-height,0px))] md:[--fd-docs-row-3:calc(var(--fd-banner-height,0px)+--spacing(2)+1px+var(--fd-header-height))] md:[--fd-docs-height:calc(100dvh---spacing(2)-1px)]"
        :style="style"
      >
        <SkipToContent />
        <component :is="slots.sidebar.main" />
        <component :is="slots.header" />
        <component :is="slots.sidebar.drawer" />
        <slot />
        <AIChatPanel v-if="aiChat?.panel" :open="aiChat.open" :class="aiChatClass">
          <RenderNode :node="aiChat.panel" />
        </AIChatPanel>
      </div>
    </SidebarProvider>
  </TreeContextProvider>
</template>
