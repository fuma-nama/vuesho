<script setup lang="ts">
import { computed, type PropType } from "vue";
import { richTextToPlainText, type NotionRichText } from "../../blocks";
import { Card } from "vuesho/ui/components/card";
import { getSafeHref, getUrlHost, getUrlLabel } from "../../url";
import { icons, type NotionLinkKind } from "./context";

/**
 * The fallback for anything that can't be rendered inline: bookmarks, unframeable embeds, downloads, and links to
 * other Notion pages.
 */
const props = defineProps({
  url: { type: String, required: true },
  kind: { type: String as PropType<NotionLinkKind>, required: true },
  caption: { type: Array as PropType<NotionRichText[]>, default: () => [] },
  label: { type: String, default: undefined },
  class: { type: String, default: undefined },
});
const href = computed(() => getSafeHref(props.url));
const Icon = computed(() => icons[props.kind]);
const title = computed(
  () => props.label || richTextToPlainText(props.caption) || getUrlLabel(props.url),
);
</script>

<template>
  <Card
    v-if="href"
    data-notion-block="link"
    :data-notion-link-kind="kind"
    :class="props.class"
    :href="href"
    :title="title"
    rel="noreferrer"
  >
    <template #icon><component :is="Icon" class="size-4" /></template>
    {{ getUrlHost(url) }}
  </Card>
</template>
