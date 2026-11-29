<script setup lang="ts">
import { computed } from "vue";
import type { OGImageProps } from "./types";

// This template ports `generate()` from `og/takumi.tsx` of Fumadocs UI.
const { page, site } = defineProps<OGImageProps>();
// A page can give the texts of its image in `ogImage`, in place of its title and description.
const texts = computed(() => {
  const own = page.pageData.ogImage;
  return own?.url === undefined ? own : undefined;
});
const title = computed(() => texts.value?.title ?? page.pageData.title);
const description = computed(() => texts.value?.description ?? page.pageData.description);
</script>

<template>
  <div
    :lang="site.lang"
    :dir="site.dir"
    style="
      display: flex;
      flex-direction: column;
      width: 100%;
      height: 100%;
      color: white;
      padding: 4rem;
      background-color: #0c0c0c;
      border-bottom: 18px solid rgba(255, 150, 255, 0.3);
    "
  >
    <p style="font-weight: 800; font-size: 82px; margin: 0">{{ title }}</p>
    <p
      style="
        font-size: 52px;
        color: rgba(240, 240, 240, 0.8);
        margin: 0;
        margin-top: 16px;
        padding-bottom: 28px;
        border-bottom: 10px dashed rgba(255, 150, 255, 0.3);
      "
    >
      {{ description }}
    </p>
    <div
      style="
        display: flex;
        flex-direction: row;
        align-items: center;
        gap: 20px;
        margin-top: auto;
        color: rgb(255, 150, 255);
      "
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="56"
        height="56"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="lucide lucide-book-icon lucide-book"
      >
        <circle cx="12" cy="12" r="11" stroke="rgb(255, 150, 255)" stroke-width="2" />
      </svg>
      <p v-if="site.name" style="font-size: 56px; font-weight: 600; margin: 0">{{ site.name }}</p>
    </div>
  </div>
</template>
