<script setup lang="ts">
/** The default layout of an operation, whose parts are its slots. */
defineOptions({ inheritAttrs: false });
</script>

<template>
  <div class="flex flex-col gap-x-6 gap-y-4 @4xl:flex-row @4xl:items-start">
    <div class="min-w-0 flex-1">
      <slot name="header" />
      <slot name="deprecated" />
      <slot name="playground" />
      <div class="my-6 empty:hidden"><slot name="description" /></div>
      <slot name="arguments" />
      <slot name="returns" />
    </div>
    <!-- It is empty when the operation has no example. -->
    <div
      class="empty:hidden @4xl:sticky @4xl:top-[calc(var(--fd-docs-row-3,0px)+1rem)] @4xl:flex @4xl:max-h-[calc(var(--fd-docs-height,100dvh)-var(--fd-docs-row-3,0px)-2rem)] @4xl:w-[400px] @4xl:flex-col"
    >
      <slot name="example" />
    </div>
  </div>
</template>
