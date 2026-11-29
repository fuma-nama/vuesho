<script setup lang="ts">
defineProps<{ label: string }>();
</script>

<template>
  <div class="grid grid-cols-1 gap-1 @sm:grid-cols-[8rem_minmax(0,1fr)] @sm:gap-3">
    <dt class="text-fd-muted-foreground">{{ label }}</dt>
    <dd class="min-w-0"><slot /></dd>
  </div>
</template>
