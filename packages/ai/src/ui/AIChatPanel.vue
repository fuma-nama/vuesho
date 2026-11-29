<script setup lang="ts">
import AIChatHeader from "./AIChatHeader.vue";
import AIChatInput from "./AIChatInput.vue";
import AIChatMessages from "./AIChatMessages.vue";

/** the chat panel, for the `aiChat` option of docs layouts */
</script>

<template>
  <div class="flex size-full flex-col">
    <AIChatHeader />
    <AIChatMessages class="flex-1" />
    <AIChatInput class="mx-3 mb-3" />
  </div>
</template>
