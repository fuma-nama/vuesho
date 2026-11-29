<script setup lang="ts">
import type { Variant } from "@/variant";

defineProps<{ variant: Variant }>();
</script>

<template>
  <span :class="variant" />
</template>
