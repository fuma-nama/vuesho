<script setup lang="ts">
import type { ButtonHTMLAttributes } from "vue";
import * as Base from "../../../../components/sidebar/base";

defineProps</* @vue-ignore */ ButtonHTMLAttributes>();
</script>

<template>
  <Base.SidebarCollapseTrigger>
    <slot />
  </Base.SidebarCollapseTrigger>
</template>
