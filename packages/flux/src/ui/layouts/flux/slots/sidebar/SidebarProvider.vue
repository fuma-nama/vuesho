<script setup lang="ts">
import * as Base from "vuesho/ui/components/sidebar/base";
import type { SidebarProviderProps } from "./index";

// Vue casts an absent boolean prop to `false`, so a default of `undefined` keeps it absent.
withDefaults(defineProps<SidebarProviderProps>(), { prefetch: undefined });
</script>

<template>
  <Base.SidebarProvider
    :default-open-level="defaultOpenLevel"
    :prefetch="prefetch"
    :collapsible="false"
  >
    <slot />
  </Base.SidebarProvider>
</template>
