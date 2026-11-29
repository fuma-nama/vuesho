<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { X } from "../../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { iconButtonClassName } from "../panels";

const props = defineProps<{ class?: HTMLAttributes["class"] }>();
const emit = defineEmits<{ click: [] }>();
const t = useTranslations({ note: "playground result display" });
const className = computed(() => cn(iconButtonClassName, props.class));
</script>

<template>
  <button
    type="button"
    :aria-label="t('Clear')"
    :title="t('Clear')"
    :class="className"
    @click="emit('click')"
  >
    <X />
  </button>
</template>
