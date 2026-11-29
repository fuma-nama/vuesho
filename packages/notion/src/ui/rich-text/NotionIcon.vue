<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotionIcon } from "../blocks";
import { cn } from "cn";

// A port of `renderNotionIcon()` of `@fumadocs/notion`. The parent renders it only when `hasNotionIcon()` is true, and
// its own fallback otherwise.
const props = defineProps({
  icon: { type: Object as PropType<NotionIcon>, required: true },
  src: { type: String, default: undefined },
  class: { type: String, default: undefined },
});
const iconClassName = computed(() =>
  cn("me-1.5 inline-block size-5 object-contain align-[-0.2em]", props.class),
);
const url = computed(() => {
  const { icon } = props;
  if (icon.type === "file") return props.src ?? icon.file.url;
  if (icon.type === "external") return props.src ?? icon.external.url;
});
</script>

<template>
  <span v-if="icon.type === 'emoji'" :class="iconClassName" data-notion-icon="emoji">{{
    icon.emoji
  }}</span>
  <img
    v-else-if="icon.type === 'custom_emoji'"
    :alt="icon.custom_emoji.name"
    :class="iconClassName"
    data-notion-icon="custom-emoji"
    :src="icon.custom_emoji.url"
  />
  <img v-else-if="url" alt="" :class="iconClassName" data-notion-icon="file" :src="url" />
</template>
