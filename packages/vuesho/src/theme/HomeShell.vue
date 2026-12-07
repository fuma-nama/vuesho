<script setup lang="ts">
// Ported from `HomeShell` of `@fumapress/core/ui/home`.
import HomeLayout from "./layouts/Home.vue";
</script>

<template>
  <HomeLayout>
    <div class="flex flex-col w-full max-w-[1400px] flex-1 px-4 py-6 mx-auto">
      <slot />
    </div>
  </HomeLayout>
</template>
