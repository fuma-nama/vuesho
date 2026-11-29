<script setup lang="ts">
import { CornerLeftUpIcon } from "../../icons";
import { computed, type HTMLAttributes } from "vue";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { Link } from "vuesho/client";
import { T } from "vuesho/ui/translate";
import { cn } from "cn";

const props = defineProps<{ href?: string; class?: HTMLAttributes["class"] }>();
const className = computed(() =>
  cn(buttonVariants({ variant: "ghost" }), "text-fd-muted-foreground gap-2 -mx-2", props.class),
);
</script>

<template>
  <Link v-if="href !== undefined" :href="href" :class="className">
    <CornerLeftUpIcon class="size-3.5" />
    <T text="Back to Home" note="blog" />
  </Link>
</template>
