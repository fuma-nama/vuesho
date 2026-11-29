<script setup lang="ts">
import { Image as DefaultImage, Link, useReplacingSlot } from "vuesho/client";
import type { BlogPost } from "../../../types";
import BlogDate from "./BlogDate.vue";

defineProps<{ post: BlogPost }>();
// The component that renders every image, which the `image` slot of the theme replaces.
const Image = useReplacingSlot("image") ?? DefaultImage;
</script>

<template>
  <Link
    :href="post.url"
    class="group flex flex-col overflow-hidden bg-fd-card rounded-2xl border shadow-sm transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
  >
    <Image
      v-if="post.image"
      :src="post.image"
      alt=""
      sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 100vw"
      loading="lazy"
      class="w-full aspect-video object-cover"
    />
    <div class="flex flex-col flex-1 p-4">
      <p class="font-medium">{{ post.title }}</p>
      <p class="text-sm text-fd-muted-foreground">{{ post.description }}</p>

      <div class="flex flex-row items-center mt-auto pt-4">
        <template v-for="author in post.authors" :key="author.name">
          <Image
            v-if="author.image"
            :src="author.image"
            :alt="author.name"
            :title="author.name"
            width="24"
            height="24"
            loading="lazy"
            class="size-6 rounded-full border-2 border-fd-card -ms-2 first:ms-0 group-hover:border-fd-accent"
          />
        </template>
        <BlogDate v-if="post.date" :date="post.date" class="ms-auto text-xs text-fd-primary" />
      </div>
    </div>
  </Link>
</template>
