<script setup lang="ts">
import { computed, h, type Component, type HTMLAttributes, type VNodeChild } from "vue";
import { useSearchContext } from "vuesho/ui/contexts/search";
import { cn } from "cn";

const props = defineProps<
  {
    class?: HTMLAttributes["class"];
  } & /* @vue-ignore */ HTMLAttributes
>();
const slots = defineSlots<{
  head?: () => VNodeChild;
  tabDropdown?: () => VNodeChild;
  tool?: () => VNodeChild;
  link?: () => VNodeChild;
  /** Replaces the default children. */
  default?: (props: { defaultChildren: Component }) => VNodeChild;
}>();
const { open } = useSearchContext();
const className = computed(() =>
  cn(
    "fixed left-0 right-(--removed-body-scroll-bar-size,0px) bottom-0 mx-auto z-40 bg-fd-popover text-fd-popover-foreground border-t shadow-lg transition-[translate,scale,opacity] duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1),cubic-bezier(0.34,1.56,0.64,1),cubic-bezier(0.25,0.1,0.35,1)] motion-reduce:transition-none sm:bottom-6 sm:rounded-2xl sm:border sm:max-w-[380px]",
    open.value && "translate-y-5 scale-90 opacity-80",
    props.class,
  ),
);

const defaultChildren = () => [
  h("div", { class: "flex flex-row items-center ps-2.5 p-1 gap-2 min-h-11" }, [
    slots.head?.(),
    h("div", { id: "flux-layout-slot", class: "flex-1" }),
  ]),
  h("div", { class: "flex flex-row gap-1.5 overflow-x-auto overflow-y-hidden p-2 sm:p-1" }, [
    h("div", { class: "flex flex-row items-center gap-2 min-w-0 flex-1" }, [slots.tabDropdown?.()]),
    h(
      "div",
      {
        class: "flex flex-row items-center text-fd-muted-foreground border-x px-0.5 empty:hidden",
      },
      [slots.link?.()],
    ),
    h("div", { class: "flex flex-row items-center text-fd-muted-foreground empty:hidden" }, [
      slots.tool?.(),
    ]),
  ]),
];
</script>

<template>
  <div :class="className">
    <slot :default-children="defaultChildren">
      <component :is="defaultChildren" />
    </slot>
  </div>
</template>
