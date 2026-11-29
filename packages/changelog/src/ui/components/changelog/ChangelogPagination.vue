<script setup lang="ts">
import { ChevronLeftIcon, ChevronRightIcon } from "../../icons";
import { computed, type HTMLAttributes } from "vue";
import { Link } from "vuesho/client";
import { cn } from "cn";

/** Links to the pages of newer and older entries. */
const props = defineProps<{ newer?: string; older?: string; class?: HTMLAttributes["class"] }>();
const linkClass =
  "inline-flex items-center gap-1.5 rounded-lg border bg-fd-card px-3 py-1.5 text-sm font-medium transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground";
const olderClass = cn(linkClass, "ms-auto");
const className = computed(() => cn("flex flex-row", props.class));
</script>

<template>
  <nav v-if="newer || older" :class="className">
    <Link v-if="newer" :href="newer" :class="linkClass">
      <ChevronLeftIcon class="size-4 rtl:rotate-180" />
      Newer
    </Link>
    <Link v-if="older" :href="older" :class="olderClass">
      Older
      <ChevronRightIcon class="size-4 rtl:rotate-180" />
    </Link>
  </nav>
</template>
