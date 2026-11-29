<script setup lang="ts">
import { computed, type AnchorHTMLAttributes, type HTMLAttributes } from "vue";
import { Edit } from "../../../icons";
import { buttonVariants } from "../../../components/ui/button";
import { useTranslations } from "../../../translate";
import { cn } from "cn";

/** The other attributes reach the `<a>`. */
const props = defineProps<
  { class?: HTMLAttributes["class"] } & /* @vue-ignore */ AnchorHTMLAttributes
>();
const t = useTranslations({ note: "edit page" });
const className = computed(() =>
  cn(
    buttonVariants({
      variant: "secondary",
      size: "sm",
    }),
    "gap-1.5 not-prose",
    props.class,
  ),
);
</script>

<template>
  <a target="_blank" rel="noreferrer noopener" :class="className">
    <slot><Edit class="size-3.5" />{{ t("Edit on GitHub") }}</slot>
  </a>
</template>
