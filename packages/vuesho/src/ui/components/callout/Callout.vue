<script setup lang="ts">
import CalloutContainer from "./CalloutContainer.vue";
import CalloutDescription from "./CalloutDescription.vue";
import CalloutTitle from "./CalloutTitle.vue";
import type { CalloutContainerProps, CalloutType } from "./index";

defineProps<
  {
    /** The title. The slot `title` takes other content. */
    title?: string;
    /**
     * @defaultValue info
     */
    type?: CalloutType;
  } & /* @vue-ignore */ Omit<CalloutContainerProps, "title">
>();
</script>

<template>
  <CalloutContainer :type="type">
    <template v-if="$slots.icon" #icon><slot name="icon" /></template>
    <CalloutTitle v-if="title || $slots.title">
      <slot name="title">{{ title }}</slot>
    </CalloutTitle>
    <CalloutDescription><slot /></CalloutDescription>
  </CalloutContainer>
</template>
