<script setup lang="ts">
import type { PropType } from "vue";
import type { NotionRichText as RichText } from "../../blocks";
import { NotionRichText } from "../../rich-text";

defineProps({ value: { type: Array as PropType<RichText[]>, required: true } });
</script>

<template>
  <figcaption v-if="value.length > 0" class="mt-2 text-sm text-fd-muted-foreground">
    <NotionRichText :value="value" />
  </figcaption>
</template>
