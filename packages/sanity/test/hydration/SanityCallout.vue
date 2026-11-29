<script setup lang="ts">
import type { PortableTextComponentProps } from "@portabletext/vue";

defineProps<PortableTextComponentProps<{ _key: string }>>();
</script>

<template>
  <aside class="own-callout" :data-key="value._key">Own callout</aside>
</template>
