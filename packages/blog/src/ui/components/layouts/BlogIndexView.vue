<script setup lang="ts">
import { ListIcon } from "../../icons";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { Link } from "vuesho/client";
import { T } from "vuesho/ui/translate";
import { cn } from "cn";
import type { BlogIndexViewProps } from "../../../types";
import type { BlogViewOptions } from ".";
import BlogGrid from "./BlogGrid.vue";

defineProps<BlogIndexViewProps>();
defineSlots<BlogViewOptions>();
const allTagsClass = cn(buttonVariants({ variant: "primary" }), "gap-2");
</script>

<template>
  <div
    class="flex flex-col gap-4 items-start border-2 border-dashed border-fd-primary rounded-xl bg-fd-primary/10 p-4 z-2 md:p-8"
  >
    <h1 class="text-3xl font-semibold">
      <slot name="heading"><T text="Blog" note="blog" /></slot>
    </h1>
    <p class="text-fd-primary overline decoration-fd-primary empty:hidden">
      <slot name="description" />
    </p>
    <Link v-if="tagsUrl !== undefined" :href="tagsUrl" :class="allTagsClass">
      <ListIcon class="size-4" />
      <T text="All Tags" note="blog tags page" />
    </Link>
  </div>

  <BlogGrid :posts="posts" />
</template>
