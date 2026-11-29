<script setup lang="ts">
import { onMounted, shallowRef } from "vue";

/** The platform is read once mounted, so hydration matches the server. */
const isMac = shallowRef(false);
onMounted(() => {
  isMac.value = /Mac|iPhone|iPad/.test(navigator.userAgent);
});
</script>

<template>
  <kbd class="hidden font-sans text-xs opacity-60 sm:inline">{{ isMac ? "⌘" : "Ctrl" }} ↵</kbd>
</template>
