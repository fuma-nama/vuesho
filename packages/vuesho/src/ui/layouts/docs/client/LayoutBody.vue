<script setup lang="ts">
import { computed, provide } from "vue";
import { TreeContextProvider } from "../../../contexts/tree";
import { useIsScrollTop } from "../../../utils/use-is-scroll-top";
import { RenderNode, useLinkItems, type LayoutTab } from "../../shared";
import { AIChatPanel, AIChatTrigger, SkipToContent, useSlotParts } from "../../shared/client";
import type { DocsLayoutProps } from "../index";
import { Container } from "../slots/container";
import { Header } from "../slots/header";
import { Sidebar, SidebarProvider, SidebarTrigger } from "../slots/sidebar";
import { LayoutKey, useBaseSlots } from "./context";
import type { DocsParts, DocsSlots } from "./index";
import LayoutTabs from "./LayoutTabs.vue";

const props = defineProps<
  Omit<DocsLayoutProps, "tabs"> & {
    tabs: LayoutTab[];
  }
>();
const slots = defineSlots<DocsSlots>();
const options = computed(() => {
  const {
    nav: { enabled: navEnabled = true, transparentMode: navTransparentMode = "none" } = {},
    sidebar: {
      enabled: sidebarEnabled = true,
      defaultOpenLevel,
      prefetch,
      banner,
      footer,
      ...sidebarProps
    } = {},
    tabMode = "auto",
  } = props;

  return {
    navEnabled,
    navTransparentMode,
    sidebarEnabled,
    defaultOpenLevel,
    prefetch,
    banner,
    footer,
    sidebarProps,
    tabMode,
  };
});
const isTop = useIsScrollTop({ enabled: () => options.value.navTransparentMode === "top" });
const isNavTransparent = computed(() =>
  options.value.navTransparentMode === "top"
    ? (isTop.value ?? true)
    : options.value.navTransparentMode === "always",
);
const part = useSlotParts(slots);
const { baseSlots, baseProps } = useBaseSlots(props, part);
const linkItems = useLinkItems(props);
const parts = computed<DocsParts>(() => ({
  ...baseSlots.value,
  header: part("header", Header),
  container: part("container", Container),
  sidebar: {
    root: part("sidebar", Sidebar),
    trigger: part("sidebar-trigger", SidebarTrigger),
  },
}));

provide(LayoutKey, {
  props: computed(() => ({
    tabMode: options.value.tabMode,
    tabs: props.tabs,
    aiChat: props.aiChat,
    ...baseProps.value,
  })),
  isNavTransparent,
  slots: parts,
  navItems: computed(() => linkItems.value.navItems),
  menuItems: computed(() => linkItems.value.menuItems),
});
</script>

<template>
  <TreeContextProvider :tree="tree">
    <SidebarProvider
      :default-open-level="options.defaultOpenLevel"
      :prefetch="options.prefetch"
      :collapsible="options.sidebarEnabled && options.sidebarProps.collapsible"
    >
      <component :is="parts.container" v-bind="containerProps">
        <SkipToContent />
        <component :is="parts.header" v-if="options.navEnabled" />
        <component
          :is="parts.sidebar.root"
          v-if="options.sidebarEnabled"
          v-bind="options.sidebarProps"
        >
          <template v-if="options.banner" #banner><RenderNode :node="options.banner" /></template>
          <template v-if="options.footer" #footer><RenderNode :node="options.footer" /></template>
        </component>
        <LayoutTabs
          v-if="options.tabMode === 'top' && tabs.length > 0"
          :tabs="tabs"
          class="z-10 bg-fd-background border-b px-6 pt-3 xl:px-8 max-md:hidden"
        />
        <slot />
        <AIChatPanel
          v-if="aiChat?.panel"
          :open="aiChat.open"
          class="[grid-area:toc] justify-self-end xl:sticky xl:top-(--fd-docs-row-1) xl:h-[calc(var(--fd-docs-height)-var(--fd-docs-row-1))] xl:border-s"
        >
          <RenderNode :node="aiChat.panel" />
        </AIChatPanel>
        <AIChatTrigger
          v-if="aiChat?.trigger"
          :open="aiChat.open"
          @update:open="aiChat.onOpenChange"
        />
      </component>
    </SidebarProvider>
  </TreeContextProvider>
</template>
