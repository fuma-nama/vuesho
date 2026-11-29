<script setup lang="ts">
import type { ButtonHTMLAttributes } from "vue";
import * as Base from "../../../../components/sidebar/base";
import { cn } from "cn";
import { itemVariants } from "./utils";

defineOptions({ inheritAttrs: false });
defineProps</* @vue-ignore */ ButtonHTMLAttributes>();

const className = cn(itemVariants(), "[&>[data-icon]]:size-3.5");
</script>

<template>
  <Base.SidebarFolderTrigger v-bind="$attrs" :class="className">
    <slot />
  </Base.SidebarFolderTrigger>
</template>
