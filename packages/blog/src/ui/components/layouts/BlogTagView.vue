<script setup lang="ts">
import { NewspaperIcon, TagIcon } from "../../icons";
import { T } from "vuesho/ui/translate";
import type { BlogTagViewProps } from "../../../types";
import type { BlogViewOptions } from ".";
import BlogGrid from "./BlogGrid.vue";
import LinkToHome from "./LinkToHome.vue";

/** A tag and its posts. */
defineProps<BlogTagViewProps>();
defineSlots<BlogViewOptions>();
</script>

<template>
  <div
    class="flex flex-col items-start gap-4 border-y p-4 pt-3.5 bg-fd-card text-fd-card-foreground shadow-inner max-sm:-mx-4 sm:rounded-xl sm:border"
  >
    <LinkToHome :href="indexUrl" />
    <h1 class="font-semibold text-2xl">
      <slot name="heading">
        <span class="inline-flex gap-2 items-center">
          <TagIcon class="text-fd-primary size-6" />
          <T text='Tag "{tag}"' note="blog tag page" :variables="{ tag: tag.tag }" />
        </span>
      </slot>
    </h1>
    <p class="text-fd-muted-foreground empty:hidden">
      <slot name="description">
        <span class="inline-flex items-center gap-1">
          <NewspaperIcon class="text-fd-primary size-3.5" />
          <T
            text="{count} matching blog posts."
            note="blog tag page"
            :variables="{ count: String(posts.length) }"
          />
        </span>
      </slot>
    </p>
  </div>

  <BlogGrid :posts="posts" />
</template>
