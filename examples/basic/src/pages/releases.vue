<script setup lang="ts">
import { definePage, Link } from "vuesho/client";
import HomeLayout from "vuesho/layouts/home";
import type app from "../../vuesho.config";
import { listReleases, releasesMarkdown } from "./_releases";
import type { Release } from "./_releases";

definePage<typeof app>({
  data: { title: "Releases" },
  props: ({ lang }) => ({ releases: listReleases(lang) }),
});

defineProps<{ releases: Release[] }>();
defineOptions({ markdown: releasesMarkdown });
</script>

<template>
  <HomeLayout>
    <div class="page">
      <h1>Releases</h1>
      <ul>
        <li v-for="release in releases" :key="release.url">
          <Link :href="release.url" class="release">{{ release.title }}</Link>
        </li>
      </ul>
    </div>
  </HomeLayout>
</template>

<style scoped>
.page {
  width: 100%;
  max-width: var(--fd-layout-width);
  margin: 0 auto;
  padding: 3rem 1rem;
}

h1 {
  margin-bottom: 1.5rem;
  font-size: 1.875rem;
  font-weight: 600;
}

ul {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.release {
  display: block;
  padding: 1rem;
  border: 1px solid var(--color-fd-border);
  border-radius: 0.5rem;
  background: var(--color-fd-card);
  color: var(--color-fd-card-foreground);
  font-weight: 500;
}

.release:hover {
  background: var(--color-fd-accent);
}
</style>
