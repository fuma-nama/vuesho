<script setup lang="ts">
import { ChevronLeftIcon, ChevronRightIcon, TagIcon } from "../../icons";
import type { VNodeChild } from "vue";
import { TOCProvider } from "vuesho/ui/components/toc";
import { Link } from "vuesho/client";
import type { TOCItemType } from "vuesho/ui/toc";
import { T } from "vuesho/ui/translate";
import type { BlogPostViewProps } from "../../../types";
import { BlogPanel } from "../panel.client";
import AdjacentPostLink from "./AdjacentPostLink.vue";
import BlogAuthorItem from "./BlogAuthorItem.vue";
import BlogDate from "./BlogDate.vue";
import LinkToHome from "./LinkToHome.vue";

/** A post, whose content is the default slot. */
withDefaults(defineProps<BlogPostViewProps & { toc?: TOCItemType[] }>(), { toc: () => [] });
defineSlots<{ default?: () => VNodeChild }>();
const shared =
  "px-1.5 py-0.5 rounded-lg text-sm text-fd-primary-foreground bg-fd-primary font-mono";
</script>

<template>
  <TOCProvider :toc="toc">
    <div
      class="border-y px-4 pt-3.5 pb-6 bg-fd-card text-fd-card-foreground shadow-inner max-sm:-mx-4 sm:rounded-xl sm:border"
    >
      <div class="flex flex-col gap-4 w-full mx-auto max-w-[900px]">
        <LinkToHome :href="indexUrl" class="w-fit" />

        <h1 class="font-semibold text-2xl">{{ post.title }}</h1>
        <p class="text-fd-muted-foreground empty:hidden">{{ post.description }}</p>
        <div
          v-if="post.authors.length > 0"
          class="flex flex-row flex-wrap items-start gap-x-6 gap-y-2"
        >
          <BlogAuthorItem v-for="author in post.authors" :key="author.name" :author="author" />
        </div>
        <div
          v-if="post.tags.length > 0 || post.date"
          class="mt-2 flex flex-row flex-wrap items-center gap-2"
        >
          <template v-if="post.tags.length > 0">
            <TagIcon class="size-4 text-fd-muted-foreground" />
            <template v-for="{ tag, url } in post.tags" :key="tag">
              <p v-if="url === undefined" :class="shared">{{ tag }}</p>
              <Link v-else :href="url" :class="shared">{{ tag }}</Link>
            </template>
          </template>

          <BlogDate
            v-if="post.date"
            :date="post.date"
            class="ms-auto text-xs text-fd-muted-foreground"
          />
        </div>
      </div>
    </div>
    <article class="prose mt-6 mx-auto w-full max-w-[900px]"><slot /></article>
    <nav v-if="newer || older" class="grid gap-2 mt-8 mx-auto w-full max-w-[900px] sm:grid-cols-2">
      <AdjacentPostLink v-if="newer" :post="newer">
        <ChevronLeftIcon class="size-3.5" />
        <T text="Newer post" note="blog post navigation" />
      </AdjacentPostLink>
      <AdjacentPostLink v-if="older" :post="older" class="sm:col-start-2 sm:items-end">
        <T text="Older post" note="blog post navigation" />
        <ChevronRightIcon class="size-3.5" />
      </AdjacentPostLink>
    </nav>

    <div class="h-12" />
    <BlogPanel />
  </TOCProvider>
</template>
