<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import * as Base from "vuesho/ui/components/sidebar/base";
import { cn } from "cn";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const depth = Base.useFolderDepth();
const { open } = Base.useFolder()!;
const className = computed(() =>
  cn(
    "relative",
    depth === 1 &&
      "before:content-[''] before:absolute before:w-px before:inset-y-1 before:bg-fd-border before:start-2.5",
    props.class,
  ),
);
const contentClass = computed(() =>
  cn("transition-opacity duration-300 ease-[ease] starting:opacity-0", !open.value && "opacity-0"),
);
</script>

<template>
  <Base.SidebarFolderContent :class="className">
    <div :class="contentClass">
      <slot />
    </div>
  </Base.SidebarFolderContent>
</template>
