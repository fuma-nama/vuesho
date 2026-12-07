<script setup lang="ts">
import { computed } from "vue";
import { Banner } from "vuesho/ui/components/banner";
import type { BannerData } from "./data";
import { renderInlineMarkdown } from "./inline-markdown";

const props = defineProps<{ banner: BannerData }>();

function hashDjb2(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

const id = computed(() => {
  const { dismissible, content } = props.banner;
  if (!dismissible) return undefined;
  return `mintlify-banner-${hashDjb2(content)}`;
});
const colors = computed(() => {
  const { light, dark } = props.banner.colors;
  return {
    "--mintlify-banner-light": light.background,
    "--mintlify-banner-light-text": light.text,
    "--mintlify-banner-dark": dark.background,
    "--mintlify-banner-dark-text": dark.text,
  };
});
const Content = () => renderInlineMarkdown(props.banner.content);
</script>

<template>
  <Banner :id="id" variant="normal" class="mintlify-banner" :style="colors">
    <span><Content /></span>
  </Banner>
</template>
