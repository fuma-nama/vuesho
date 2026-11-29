<script setup lang="ts">
// The home layout around a page that isn't a content page, like a view of a plugin or the not found page, as
// `HomeShell` of `@fumapress/core/ui/home` renders them.
import HomeLayout from "./layouts/Home.vue";
</script>

<template>
  <HomeLayout>
    <div class="flex flex-col w-full max-w-[1400px] flex-1 px-4 py-6 mx-auto">
      <slot />
    </div>
  </HomeLayout>
</template>
