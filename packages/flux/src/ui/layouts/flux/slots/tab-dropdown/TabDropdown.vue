<script setup lang="ts">
import { computed, shallowRef, toRef } from "vue";
import { Check, ChevronsUpDown } from "../../../../icons";
import { Popover, PopoverContent, PopoverTrigger } from "vuesho/ui/components/ui/popover";
import { useTabsGroups, useTreePath } from "vuesho/ui/contexts/tree";
import { Link, useRoute } from "vuesho/client";
import { cn } from "cn";
import { isLayoutTabActive, RenderNode, type LayoutTab } from "vuesho/ui/layouts/shared";
import type { TabDropdownProps } from "./index";

defineOptions({ inheritAttrs: false });

const props = defineProps<TabDropdownProps>();
const open = shallowRef(false);
const route = useRoute();
const pathname = toRef(() => route.path);
const path = useTreePath();
const groups = useTabsGroups(() => props.tabs);
const tabs = computed(
  () => groups.value.findLast((group) => typeof group.active?.root !== "string")?.options,
);
const selectedIdx = computed(() => {
  return (
    tabs.value?.findLastIndex((item) => isLayoutTabActive(item, path.value, pathname.value)) ?? -1
  );
});

const onClick = () => {
  open.value = false;
};

const triggerClass = computed(() =>
  cn(
    "flex items-center gap-2 rounded-xl overflow-hidden p-1.5 border shadow-sm text-sm text-start transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground data-[state=open]:bg-fd-accent data-[state=open]:text-fd-accent-foreground",
    props.class,
  ),
);
const linkProps = (item: LayoutTab) => ({
  ...item.props,
  class: cn(
    "flex items-center gap-1.5 rounded-lg p-1.5 hover:bg-fd-accent hover:text-fd-accent-foreground",
    item.props?.class,
  ),
});
function labelClass(index: number, current: number): string {
  return cn(
    "col-start-1 row-start-1 flex min-w-0 overflow-hidden items-center text-nowrap gap-1.5 transition-[translate,opacity,visibility] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1),cubic-bezier(0.25,0.1,0.35,1),cubic-bezier(0.25,0.1,0.35,1)] motion-reduce:transition-none",
    index !== current && "invisible opacity-0",
    index < current && "-translate-y-full",
    index > current && "translate-y-full",
  );
}
const checkClass = (isActive: boolean) =>
  cn("shrink-0 ms-auto size-3.5 text-fd-primary", !isActive && "invisible");
</script>

<template>
  <Popover v-if="tabs" v-model:open="open">
    <PopoverTrigger
      v-if="selectedIdx !== -1 || $slots.placeholder"
      v-bind="$attrs"
      :class="triggerClass"
    >
      <span class="grid w-full min-w-0">
        <span v-if="$slots.placeholder" :class="labelClass(-1, selectedIdx)">
          <slot name="placeholder" />
        </span>
        <span v-for="(tab, i) in tabs" :key="i" :class="labelClass(i, selectedIdx)">
          <div class="size-4.5 shrink-0 empty:hidden"><RenderNode :node="tab.icon" /></div>
          <p class="font-medium"><RenderNode :node="tab.title" /></p>
        </span>
      </span>

      <ChevronsUpDown class="shrink-0 ms-auto size-4 text-fd-muted-foreground" />
    </PopoverTrigger>
    <PopoverContent align="start" class="flex flex-col gap-1 max-w-svw p-1 fd-scroll-container">
      <template v-for="(item, i) in tabs" :key="item.url">
        <Link
          v-if="i === selectedIdx || !item.unlisted"
          :href="item.url"
          v-bind="linkProps(item)"
          @click="onClick"
        >
          <div class="shrink-0 mb-auto size-4.5 empty:hidden"><RenderNode :node="item.icon" /></div>
          <div>
            <p class="text-sm font-medium leading-none"><RenderNode :node="item.title" /></p>
            <p class="text-[0.8125rem] text-fd-muted-foreground mt-1 empty:hidden">
              <RenderNode :node="item.description" />
            </p>
          </div>

          <Check :class="checkClass(i === selectedIdx)" />
        </Link>
      </template>
    </PopoverContent>
  </Popover>
</template>
