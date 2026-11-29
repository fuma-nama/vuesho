<script setup lang="ts">
import { formatDay, useChangelogTimeline } from "./context";

const { filtered, grouped, hasMore, loadMore } = useChangelogTimeline();
</script>

<template>
  <p v-if="filtered.length === 0" class="text-sm text-fd-muted-foreground py-4">
    No releases match these filters.
  </p>
  <div v-else class="flex flex-col gap-8">
    <section v-for="[month, items] in grouped" :key="month" class="relative">
      <h2
        class="sticky top-0 z-1 bg-fd-background/80 py-4 text-sm font-medium text-fd-muted-foreground backdrop-blur-sm"
      >
        {{ month }}
      </h2>
      <ol class="relative ms-3 border-s border-fd-border ps-6">
        <li v-for="entry in items" :key="entry.url" class="relative pb-10 last:pb-0">
          <span
            class="absolute -start-6 translate-x-[calc(-50%-0.5px)] top-1.5 size-2.5 rounded-full border-2 border-fd-primary bg-fd-background"
          />
          <div class="flex flex-wrap items-center gap-1.5 mb-4">
            <time
              :datetime="entry.date.toISOString()"
              class="text-xs font-medium tabular-nums text-fd-primary pe-2"
            >
              {{ formatDay(entry.date) }}
            </time>
            <span
              v-for="pkg in entry.packages"
              :key="pkg.name"
              class="rounded-md border shadow-sm bg-fd-secondary px-1.5 py-0.5 font-mono text-xs text-fd-secondary-foreground"
            >
              {{ pkg.name }}@{{ pkg.version }}
            </span>
          </div>
          <article
            class="prose text-sm text-fd-muted-foreground max-w-none prose-h2:text-lg prose-h2:mb-3 prose-h3:text-base prose-h3:mb-2"
          >
            <component :is="entry.body" v-if="entry.body" />
          </article>
        </li>
      </ol>
    </section>

    <button
      v-if="hasMore"
      type="button"
      class="mx-auto rounded-lg border border-fd-border bg-fd-card px-4 py-2 text-sm font-medium transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
      @click="loadMore"
    >
      Load more
    </button>
  </div>
</template>
