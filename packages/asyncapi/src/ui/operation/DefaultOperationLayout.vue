<script setup lang="ts">
/** The default layout of an operation, whose parts are its slots. */
defineOptions({ inheritAttrs: false });
// The column of the code samples is empty when no code sample supports the server, and the messages lay out their
// examples beside them.
</script>

<template>
  <div>
    <div class="flex flex-col gap-x-6 gap-y-4 @4xl:flex-row @4xl:items-start">
      <div class="min-w-0 flex-1">
        <slot name="header" />
        <slot name="connection" />
        <slot name="description" />
        <slot name="auth-schemes" />
        <slot name="parameters" />
      </div>
      <div
        class="empty:hidden @4xl:sticky @4xl:top-[calc(var(--fd-docs-row-3,0px)+1rem)] @4xl:flex @4xl:max-h-[calc(var(--fd-docs-height,100dvh)-var(--fd-docs-row-3,0px)-2rem)] @4xl:w-[400px] @4xl:flex-col"
      >
        <slot name="usage" />
      </div>
    </div>
    <slot name="messages" />
    <slot name="reply" />
    <slot name="bindings" />
  </div>
</template>
