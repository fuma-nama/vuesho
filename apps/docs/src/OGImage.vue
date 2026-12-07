<script setup lang="ts">
import type { OGImageProps } from "vuesho/og";
import { inks, Mark, paper } from "./logo";

const { title, description, site } = defineProps<OGImageProps>();
const ink = inks.light;
const inkAt30Percent = `${ink}4d`;
</script>

<template>
  <div
    :lang="site.lang"
    :dir="site.dir"
    :style="{
      display: 'flex',
      flexDirection: 'column',
      width: '100%',
      height: '100%',
      padding: '72px 80px 64px',
      color: ink,
      backgroundColor: paper,
      fontFamily: 'Newsreader',
    }"
  >
    <span style="font-size: 72px; font-weight: 400; line-height: 1.08; letter-spacing: -0.01em">
      {{ title }}
    </span>
    <p
      style="margin-top: 28px; font-size: 34px; font-weight: 300; line-height: 1.35; opacity: 0.75"
    >
      {{ description }}
    </p>
    <div
      :style="{
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        gap: '14px',
        marginTop: 'auto',
        paddingTop: '28px',
        borderTop: `1px solid ${inkAt30Percent}`,
      }"
    >
      <Mark :size="56" mode="light" />
      <span :style="{ fontFamily: 'Playfair Display', fontSize: '40px', fontWeight: 900 }">
        {{ site.name }}
      </span>
    </div>
  </div>
</template>
