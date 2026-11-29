<script setup lang="ts">
import { computed } from "vue";
import { Image as DefaultImage, useReplacingSlot } from "vuesho/client";
import { cn } from "cn";
import type { BlogAuthor } from "../../../types";

const props = defineProps<{ author: BlogAuthor }>();
const className = "inline-flex items-center gap-2 text-sm";
const linkClass = cn(className, "transition-colors hover:text-fd-primary");
const tag = computed(() => (props.author.url ? "a" : "span"));
// The component that renders every image, which the `image` slot of the theme replaces.
const Image = useReplacingSlot("image") ?? DefaultImage;
</script>

<template>
  <component :is="tag" :href="author.url || undefined" :class="author.url ? linkClass : className">
    <Image
      v-if="author.image"
      :src="author.image"
      alt=""
      width="28"
      height="28"
      loading="lazy"
      class="size-7 rounded-full"
    />
    <span class="flex flex-col leading-tight">
      <span class="font-medium">{{ author.name }}</span>
      <span v-if="author.title" class="text-xs text-fd-muted-foreground">{{ author.title }}</span>
    </span>
  </component>
</template>
