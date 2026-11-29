<script setup lang="ts">
import { computed, shallowRef, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import { Check, Copy } from "../../../icons";
import { buttonVariants } from "../../../components/ui/button";
import { useTranslations } from "../../../translate";
import { cn } from "cn";
import { useCopyButton } from "../../../utils/use-copy-button";
import { addBasePath } from "vuesho/client";
import { cache } from "./context";

const props = defineProps<
  {
    /** A URL to fetch the raw Markdown of the page from. */
    markdownUrl: string;
    class?: HTMLAttributes["class"];
  } & /* @vue-ignore */ ButtonHTMLAttributes
>();
const t = useTranslations({ note: "page actions" });
const isLoading = shallowRef(false);
const [checked, onClick] = useCopyButton(async () => {
  const markdownUrl = addBasePath(props.markdownUrl);
  const cached = cache.get(markdownUrl);
  if (cached) return navigator.clipboard.writeText(cached);

  isLoading.value = true;

  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/plain": fetch(markdownUrl).then(async (res) => {
          if (!res.ok) throw new Error(`Failed to fetch ${markdownUrl}: ${res.status}`);
          const content = await res.text();
          if (import.meta.env.PROD) cache.set(markdownUrl, content);
          return content;
        }),
      }),
    ]);
  } finally {
    isLoading.value = false;
  }
});

const className = computed(() =>
  cn(
    buttonVariants({
      variant: "secondary",
      size: "sm",
      className: "gap-2 [&_svg]:size-3.5 [&_svg]:text-fd-muted-foreground",
    }),
    props.class,
  ),
);
</script>

<template>
  <button :disabled="isLoading" aria-live="polite" :class="className" @click="onClick">
    <Check v-if="checked" /><Copy v-else /><slot>{{
      checked ? t("Copied Markdown") : t("Copy Markdown")
    }}</slot>
  </button>
</template>
