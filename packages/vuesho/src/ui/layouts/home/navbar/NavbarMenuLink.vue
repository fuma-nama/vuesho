<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { NavigationMenuLink } from "reka-ui";
import { Link } from "vuesho/client";
import { cn } from "cn";

defineOptions({ inheritAttrs: false });

const props = withDefaults(
  defineProps<{
    href?: string;
    /** Whether the href is an external URL. It is detected by default. */
    external?: boolean;
    /** Prefetches the link. */
    prefetch?: boolean;
    class?: HTMLAttributes["class"];
  }>(),
  {
    external: undefined,
    prefetch: undefined,
  },
);
const className = computed(() =>
  cn(
    "flex flex-col gap-2 rounded-lg border bg-fd-card p-3 transition-colors hover:bg-fd-accent/80 hover:text-fd-accent-foreground",
    props.class,
  ),
);
</script>

<template>
  <NavigationMenuLink as-child>
    <Link :href="href" :external="external" :prefetch="prefetch" v-bind="$attrs" :class="className">
      <slot />
    </Link>
  </NavigationMenuLink>
</template>
