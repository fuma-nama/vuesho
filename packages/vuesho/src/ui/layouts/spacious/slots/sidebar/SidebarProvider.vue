<script setup lang="ts">
import * as Base from "../../../../components/sidebar/base";
import type { SidebarProviderProps } from "./index";

// Vue casts an absent boolean prop to `false`, so a default of `undefined` keeps it absent.
const props = withDefaults(defineProps<SidebarProviderProps>(), { prefetch: undefined });
</script>

<template>
  <Base.SidebarProvider v-bind="props">
    <slot />
  </Base.SidebarProvider>
</template>
