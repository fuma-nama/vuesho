<script setup lang="ts">
import { onMounted, shallowRef, type HTMLAttributes } from "vue";
import PageTOCPopoverPhysical from "./PageTOCPopoverPhysical.vue";

/** The attributes reach `PageTOCPopoverPhysical`. */
defineOptions({ inheritAttrs: false });
defineProps</* @vue-ignore */ HTMLAttributes>();

const container = shallowRef<HTMLElement | null>(null);

onMounted(() => {
  const element = document.getElementById("flux-layout-slot");
  if (!element) return;
  container.value = element;
});
</script>

<template>
  <Teleport v-if="container" :to="container">
    <PageTOCPopoverPhysical v-bind="$attrs"><slot /></PageTOCPopoverPhysical>
  </Teleport>
</template>
