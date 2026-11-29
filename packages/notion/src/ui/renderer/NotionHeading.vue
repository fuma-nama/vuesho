<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotionColor, NotionRichText as RichText, NotionBlock } from "../blocks";
import { Heading } from "vuesho/ui/components/heading";
import { cn } from "cn";
import { colorAttribute, getNotionColorClassName } from "../colors";
import { NotionRichText } from "../rich-text";
import NotionBlocks from "./NotionBlocks.vue";
import NotionToggle from "./NotionToggle.vue";

const props = defineProps({
  block: { type: Object as PropType<NotionBlock>, required: true },
  as: { type: String as PropType<"h1" | "h2" | "h3" | "h4">, required: true },
  value: {
    type: Object as PropType<{ rich_text: RichText[]; color: NotionColor; is_toggleable: boolean }>,
    required: true,
  },
});
const className = computed(() => getNotionColorClassName(props.value.color));
const color = computed(() => colorAttribute(props.value.color));
const toggleClass = computed(() => cn("my-0! scroll-m-28", className.value));
// `Heading`'s anchor is a link, which cannot be nested inside the collapsible's trigger button
</script>

<template>
  <Heading
    v-if="!value.is_toggleable"
    :as="as"
    :class="className"
    :data-notion-color="color"
    :id="block.id"
  >
    <NotionRichText :value="value.rich_text" />
  </Heading>
  <NotionToggle
    v-else
    class="my-4"
    data-notion-block="toggle-heading"
    trigger-class="group inline-flex w-full items-center gap-2"
  >
    <template #trigger>
      <component :is="as" :class="toggleClass" :data-notion-color="color" :id="block.id">
        <NotionRichText :value="value.rich_text" />
      </component>
    </template>
    <NotionBlocks v-if="block.children" :blocks="block.children" />
  </NotionToggle>
</template>
