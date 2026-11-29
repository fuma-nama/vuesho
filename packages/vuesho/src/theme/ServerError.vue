<script setup lang="ts">
// Fumadocs UI has no page of an error, so this is the default page of Next.js, in the home layout of the not found
// page. A site with its own texts gives its own `ServerError` in its theme.
import HomeShell from "./HomeShell.vue";
</script>

<template>
  <HomeShell>
    <div class="flex flex-col px-8 justify-center flex-1 text-center items-center gap-4">
      <h1 class="text-6xl font-bold text-fd-muted-foreground">500</h1>
      <h2 class="text-2xl font-semibold">Internal Server Error</h2>
    </div>
  </HomeShell>
</template>
