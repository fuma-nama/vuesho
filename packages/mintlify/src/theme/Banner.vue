<script setup lang="ts">
import { computed } from "vue";
import { Banner } from "vuesho/ui/components/banner";
import type { BannerData } from "./data";
import { renderInlineMarkdown } from "./inline-markdown";

const props = defineProps<{ banner: BannerData }>();

// An `id` gives the banner its button that closes it, and follows the banner of the language the reader switches to. It
// has a hash of the content, djb2, so a new announcement shows again after the reader closed the previous one.
const id = computed(() => {
  const { dismissible, content } = props.banner;
  if (!dismissible) return undefined;

  let hash = 5381;
  for (let i = 0; i < content.length; i++) hash = ((hash << 5) + hash + content.charCodeAt(i)) | 0;
  return `mintlify-banner-${(hash >>> 0).toString(36)}`;
});
// The CSS of the banner in the head picks the colors of the color mode.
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
