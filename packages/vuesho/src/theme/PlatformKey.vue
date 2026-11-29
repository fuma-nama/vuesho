<script setup lang="ts">
import { onMounted, shallowRef } from "vue";

/**
 * A key of a hot key as the platform names it: `mac` on the server and on Apple's systems, and `other` once mounted on
 * the others, as `MetaOrControl` of the UI tells them apart.
 */
const props = defineProps<{ mac: string; other: string }>();
const text = shallowRef(props.mac);

onMounted(() => {
  if (/Windows|Linux/i.test(navigator.userAgent)) text.value = props.other;
});
</script>

<template>{{ text }}</template>
