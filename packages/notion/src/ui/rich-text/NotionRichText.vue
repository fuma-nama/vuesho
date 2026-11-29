<script setup lang="ts">
import type { PropType } from "vue";
import type { NotionRichText } from "../blocks";
import RichTextItem from "./RichTextItem.vue";

defineProps({ value: { type: Array as PropType<NotionRichText[]>, required: true } });
</script>

<template>
  <RichTextItem v-for="(item, index) in value" :key="index" :item="item" />
</template>
