<script setup lang="ts">
import { computed, provide } from "vue";
import { TreeContextProvider } from "../../../contexts/tree";
import { useIsScrollTop } from "../../../utils/use-is-scroll-top";
import { RenderNode, useLinkItems, type LayoutTab } from "../../shared";
import { AIChatPanel, AIChatTrigger, SkipToContent, useSlotParts } from "../../shared/client";
import type { DocsLayoutProps } from "../index";
import { Container } from "../slots/container";
import { Header } from "../slots/header";
import { Sidebar, SidebarCollapseTrigger, SidebarProvider, SidebarTrigger } from "../slots/sidebar";
import { LayoutKey, useBaseSlots } from "./context";
import type { DocsParts, DocsSlots } from "./index";

const props = withDefaults(
  defineProps<
    Omit<DocsLayoutProps, "tabs"> & {
      tabs: LayoutTab[];
    }
  >(),
  { tabMode: "sidebar" },
);
const slots = defineSlots<DocsSlots>();
const options = computed(() => {
  const {
    nav: { enabled: navEnabled = true, transparentMode: navTransparentMode = "none" } = {},
    sidebar: { defaultOpenLevel, prefetch, ...sidebarProps } = {},
  } = props;

  return { navEnabled, navTransparentMode, defaultOpenLevel, prefetch, sidebarProps };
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
    collapseTrigger: part("sidebar-collapse-trigger", SidebarCollapseTrigger),
  },
}));

provide(LayoutKey, {
  props: computed(() => ({
    tabs: props.tabs,
    tabMode: props.tabMode,
    sidebar: options.value.sidebarProps,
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
      :collapsible="options.sidebarProps.collapsible"
    >
      <component :is="parts.container" v-bind="containerProps">
        <SkipToContent />
        <component :is="parts.header" v-if="options.navEnabled" />
        <component :is="parts.sidebar.root" v-bind="options.sidebarProps" />
        <slot />
        <AIChatPanel
          v-if="aiChat?.panel"
          :open="aiChat.open"
          class="[grid-area:toc] justify-self-end xl:sticky xl:max-w-full xl:top-(--fd-docs-row-3) xl:h-[calc(var(--fd-docs-height)-var(--fd-docs-row-3))] xl:border-s"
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
