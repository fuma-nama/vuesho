<script setup lang="ts">
import { TagIcon } from "../../icons";
import { Link } from "vuesho/client";
import { T } from "vuesho/ui/translate";
import type { BlogTagsViewProps } from "../../../types";
import type { BlogViewOptions } from ".";
import LinkToHome from "./LinkToHome.vue";

defineProps<BlogTagsViewProps>();
defineSlots<BlogViewOptions>();
</script>

<template>
  <div
    class="flex flex-col items-start gap-4 border-y px-4 pt-3.5 pb-6 bg-fd-card text-fd-card-foreground shadow-inner max-sm:-mx-4 sm:rounded-xl sm:border"
  >
    <LinkToHome :href="indexUrl" />
    <h1 class="font-semibold text-2xl">
      <slot name="heading"><T text="All Tags" note="blog tags page" /></slot>
    </h1>
    <p class="text-fd-muted-foreground empty:hidden">
      <slot name="description">
        <span class="flex items-center gap-1">
          <TagIcon class="size-3.5 text-fd-primary" />
          <T
            text="{count} tags in total."
            note="blog tags page"
            :variables="{ count: String(tags.length) }"
          />
        </span>
      </slot>
    </p>
  </div>

  <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-4 md:grid-cols-4 xl:grid-cols-6">
    <Link
      v-for="{ tag, count, url } in tags"
      :key="tag"
      :href="url"
      class="flex flex-row items-center gap-2 bg-fd-card text-fd-card-foreground border font-mono rounded-lg px-2 py-1 transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
    >
      <TagIcon class="size-3.5 text-fd-muted-foreground" />
      <p class="font-medium">{{ tag }}</p>
      <p class="ms-auto text-sm text-fd-muted-foreground">{{ count }}</p>
    </Link>
  </div>
</template>
