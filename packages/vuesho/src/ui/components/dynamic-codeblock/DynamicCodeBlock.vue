<script setup lang="ts">
import { getHighlighter } from "vuesho/client";
import * as Base from "../dynamic-codeblock.core";
import type { DynamicCodeblockProps } from "./index";

const props = withDefaults(defineProps<DynamicCodeblockProps>(), {
  wrapInSuspense: true,
  options: () => ({}),
});
// The slots of the code block, as the core block has them.
const slots = defineSlots<InstanceType<typeof Base.DynamicCodeBlock>["$slots"]>();
</script>

<template>
  <Base.DynamicCodeBlock :highlighter="getHighlighter" v-bind="props">
    <template v-if="slots.title" #title><slot name="title" /></template>
    <template v-if="slots.icon" #icon><slot name="icon" /></template>
    <template v-if="slots.actions" #actions="actions"
      ><slot name="actions" v-bind="actions"
    /></template>
  </Base.DynamicCodeBlock>
</template>
