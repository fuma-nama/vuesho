<script setup lang="ts">
import { computed, provide, shallowRef, toRef } from "vue";
import { StfProvider, useStf } from "@vuesho/stf";
import { cloneArgs } from "../utils/args";
import { StoryKey, type StoryProviderProps } from "./context";

/**
 * The state of a story: its selected variant and the arguments of the rendered component.
 */
const props = defineProps<StoryProviderProps>();
const variant = shallowRef(props.presets[0]!.variant);
const preset = computed(() => props.presets.find((preset) => preset.variant === variant.value));
const stf = useStf({
  defaultValues: () => cloneArgs(preset.value?.defaultValues ?? {}),
});

provide(StoryKey, {
  presets: toRef(props, "presets"),
  displayName: toRef(props, "displayName"),
  Component: toRef(props, "Component"),
  frame: toRef(props, "frame"),
  preset,
  variant,
  setVariant(value) {
    const preset = props.presets.find((preset) => preset.variant === value);
    if (!preset) return;

    variant.value = value;
    stf.dataEngine.reset(cloneArgs(preset.defaultValues ?? {}));
  },
});
</script>

<template>
  <StfProvider :value="stf"><slot /></StfProvider>
</template>
