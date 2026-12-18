<script setup lang="ts">
/** The default layout of an operation, whose parts are its slots. */
defineOptions({ inheritAttrs: false });
</script>

<template>
  <div class="flex flex-col gap-x-6 gap-y-4 @4xl:flex-row @4xl:items-start">
    <div class="min-w-0 flex-1 prose-no-margin">
      <slot name="header" />
      <slot name="description" />
      <slot name="api-playground" />
      <slot name="auth-schemes" />
      <slot name="parameters" />
      <slot name="body" />
      <slot name="responses" />
      <slot name="callbacks" />
    </div>
    <div
      class="@4xl:sticky @4xl:top-[calc(var(--fd-docs-row-3,0px)+1rem)] @4xl:flex @4xl:max-h-[calc(var(--fd-docs-height,100dvh)-var(--fd-docs-row-3,0px)-2rem)] @4xl:w-[400px] @4xl:flex-col"
    >
      <slot name="api-example" />
    </div>
  </div>
</template>
