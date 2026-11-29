<script setup lang="ts">
import { Check, Clipboard } from "../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";

/** Copies the code below, like the copy button of code blocks. */
const props = defineProps<{ text: string }>();
const t = useTranslations({ note: "code block" });
const [checked, onCopy] = useCopyButton(() => navigator.clipboard.writeText(props.text));
const className = cn(
  buttonVariants({ size: "icon-xs" }),
  "hover:text-fd-accent-foreground data-checked:text-fd-accent-foreground",
);
</script>

<template>
  <button
    type="button"
    aria-live="polite"
    :data-checked="checked || undefined"
    :class="className"
    @click="onCopy"
  >
    <Check v-if="checked" />
    <Clipboard v-else />
    <span class="sr-only">
      {{
        checked ? t("Copied Text", { note: "aria-label" }) : t("Copy Text", { note: "aria-label" })
      }}
    </span>
  </button>
</template>
