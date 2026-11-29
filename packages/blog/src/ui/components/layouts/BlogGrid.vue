<script setup lang="ts">
import type { BlogPost } from "../../../types";
import BlogItem from "./BlogItem.vue";

defineProps<{ posts: BlogPost[] }>();
</script>

<template>
  <div class="grid grid-cols-1 gap-2 mt-4 md:grid-cols-3 xl:grid-cols-4">
    <BlogItem v-for="post in posts" :key="post.url" :post="post" />
  </div>
</template>
