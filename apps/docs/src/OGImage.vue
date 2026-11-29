<script setup lang="ts">
import type { OGImageProps } from "vuesho/og";
import { Mark } from "./logo";

// The template of the Open Graph images of the Fumadocs docs (`app/og/[...slug]/generate.tsx`), in JetBrains Mono,
// with the mark of Vuesho.
const { page, site } = defineProps<OGImageProps>();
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
      background-color: rgb(10, 10, 10);
      font-family: JetBrainsMono;
    "
  >
    <div style="display: flex; flex-direction: column; width: 100%; height: 100%; padding: 4rem">
      <span style="font-weight: 600; font-size: 76px">{{ page.pageData.title }}</span>
      <p style="font-size: 48px; color: rgba(240, 240, 240, 0.7)">
        {{ page.pageData.description }}
      </p>
      <div
        style="
          display: flex;
          flex-direction: row;
          align-items: center;
          gap: 24px;
          margin-top: auto;
          color: rgb(240, 240, 240);
        "
      >
        <Mark :size="80" mode="dark" />
        <span style="font-size: 46px; font-weight: 600">{{ site.name }}</span>
      </div>
    </div>
  </div>
</template>
