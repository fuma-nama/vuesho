<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";
import { CheckIcon, CopyIcon } from "./icons";
import Action from "./Action.vue";
import IconSwap from "./IconSwap.vue";

const props = defineProps<{ text: string; class?: HTMLAttributes["class"] }>();
const t = useTranslations({ note: "AI chat" });
const [checked, onClick] = useCopyButton(() => navigator.clipboard.writeText(props.text));
</script>

<template>
  <Action :label="checked ? t('Copied') : t('Copy')" :class="props.class" @click="onClick">
    <IconSwap :swapped="checked">
      <template #from><CopyIcon /></template>
      <template #to><CheckIcon /></template>
    </IconSwap>
  </Action>
</template>
