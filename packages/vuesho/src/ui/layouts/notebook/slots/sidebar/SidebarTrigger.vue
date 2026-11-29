<script setup lang="ts">
import type { ButtonHTMLAttributes } from "vue";
import * as Base from "../../../../components/sidebar/base";

defineProps</* @vue-ignore */ ButtonHTMLAttributes>();
</script>

<template>
  <Base.SidebarTrigger>
    <slot />
  </Base.SidebarTrigger>
</template>
