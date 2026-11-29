<script setup lang="ts">
import { computed, type HTMLAttributes, type VNodeChild } from "vue";
import { Link } from "vuesho/client";
import { cn } from "cn";
import type { BlogPost } from "../../../types";

const props = defineProps<{ post: BlogPost; class?: HTMLAttributes["class"] }>();
defineSlots<{ default?: () => VNodeChild }>();
const className = computed(() =>
  cn(
    "flex flex-col gap-1 bg-fd-card text-fd-card-foreground rounded-xl border p-4 transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
    props.class,
  ),
);
</script>

<template>
  <Link :href="post.url" :class="className">
    <span class="inline-flex items-center gap-1 text-xs text-fd-muted-foreground">
      <slot />
    </span>
    <span class="font-medium">{{ post.title }}</span>
  </Link>
</template>
