<script setup lang="ts">
defineProps({ title: { type: String, required: true }, url: { type: String, required: true } });
</script>

<template>
  <iframe
    allow="
      accelerometer;
      autoplay;
      clipboard-write;
      encrypted-media;
      fullscreen;
      gyroscope;
      picture-in-picture;
    "
    allowfullscreen
    class="block min-h-[min(32rem,70vh)] w-full rounded-xl border border-fd-border bg-fd-muted max-sm:min-h-64"
    loading="lazy"
    referrerpolicy="strict-origin-when-cross-origin"
    sandbox="allow-forms allow-popups allow-presentation allow-same-origin allow-scripts"
    :src="url"
    :title="title"
  />
</template>
