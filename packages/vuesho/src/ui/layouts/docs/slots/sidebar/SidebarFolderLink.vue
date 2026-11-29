<script setup lang="ts">
import { computed, type AnchorHTMLAttributes, type HTMLAttributes } from "vue";
import * as Base from "../../../../components/sidebar/base";
import { cn } from "cn";
import { getItemOffset, itemVariants } from "./utils";

const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ AnchorHTMLAttributes
>();
const depth = Base.useFolderDepth();
const className = computed(() =>
  cn(itemVariants({ variant: "link", highlight: depth > 1 }), "w-full", props.class),
);
</script>

<template>
  <Base.SidebarFolderLink
    :class="className"
    :style="{ paddingInlineStart: getItemOffset(depth - 1) }"
  >
    <slot />
  </Base.SidebarFolderLink>
</template>
