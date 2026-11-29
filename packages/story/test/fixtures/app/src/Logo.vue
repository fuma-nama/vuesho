<script setup lang="ts">
import icon from "./logo.svg";

defineProps<{ size: number }>();
</script>

<template>
  <img :src="icon" :width="size" />
</template>
