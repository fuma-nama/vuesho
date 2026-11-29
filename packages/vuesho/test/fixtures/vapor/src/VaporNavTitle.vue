<script setup vapor lang="ts">
defineProps<{ class?: string }>();
</script>

<template>
  <a id="vapor-nav-title" href="/" :class="$props.class">Vapor site</a>
</template>
