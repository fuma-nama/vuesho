<script lang="ts">
import { defineComponent, type PropType } from "vue";

/** An item of a list. */
export const Item = defineComponent({
  props: {
    /** Its text. */
    text: { type: String, required: true },
  },
});

export default defineComponent({
  props: {
    items: { type: Array as PropType<string[]>, default: () => [] },
  },
});
</script>

<template>
  <ul></ul>
</template>
