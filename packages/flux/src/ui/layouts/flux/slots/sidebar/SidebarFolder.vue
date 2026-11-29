<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import * as Base from "vuesho/ui/components/sidebar/base";

defineProps</* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <Base.SidebarFolder>
    <slot />
  </Base.SidebarFolder>
</template>
