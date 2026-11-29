<script setup lang="ts">
import { Check, Copy } from "../../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { useCopyButton } from "vuesho/ui/utils/use-copy-button";
import ActionButton from "./ActionButton.vue";

const props = defineProps<{ text: string }>();
const t = useTranslations({ note: "playground" });
const [isChecked, onCopy] = useCopyButton(() => navigator.clipboard.writeText(props.text));
</script>

<template>
  <ActionButton
    :label="isChecked ? t('Copied', { note: 'aria-label' }) : t('Copy', { note: 'aria-label' })"
    @click="onCopy"
  >
    <Check v-if="isChecked" />
    <Copy v-else />
  </ActionButton>
</template>
