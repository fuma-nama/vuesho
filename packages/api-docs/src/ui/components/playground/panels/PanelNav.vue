<script setup lang="ts">
import { ArrowLeft } from "../../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { crumbClassName } from "./classes";

/**
 * The bar on top of a panel, which goes back to the overview from `root`, also a slot of the same name. The default
 * slot holds the crumbs after it, and the slot `end` goes at its end.
 */
defineProps<{ root?: string }>();
const emit = defineEmits<{ root: []; back: [] }>();
defineSlots<{ default?: () => unknown; root?: () => unknown; end?: () => unknown }>();
const t = useTranslations({ note: "playground" });
const backClassName = cn(
  buttonVariants({ variant: "ghost", size: "icon-xs" }),
  "me-1 text-fd-muted-foreground",
);
</script>

<template>
  <nav
    :aria-label="t('Breadcrumb')"
    class="flex h-10 shrink-0 items-center gap-1 border-b ps-1.5 pe-1.5 text-[0.8125rem]"
  >
    <button type="button" :aria-label="t('Back')" :class="backClassName" @click="emit('back')">
      <ArrowLeft />
    </button>
    <ol class="flex min-w-0 items-center gap-0.5">
      <li class="flex min-w-0 shrink-0 items-center">
        <button type="button" :class="crumbClassName" @click="emit('root')">
          <slot name="root">{{ root }}</slot>
        </button>
      </li>
      <slot />
    </ol>
    <slot name="end" />
  </nav>
</template>
