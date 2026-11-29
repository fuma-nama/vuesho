<script setup lang="ts">
import * as Base from "../../../../components/sidebar/base";
import type { SidebarProviderProps } from "./index";

defineProps</* @vue-ignore */ SidebarProviderProps>();
</script>

<template>
  <Base.SidebarProvider>
    <slot />
  </Base.SidebarProvider>
</template>
