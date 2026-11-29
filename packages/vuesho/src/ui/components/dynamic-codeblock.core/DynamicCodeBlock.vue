<script setup lang="ts">
import { computed } from "vue";
import Base from "./Base.vue";
import type { CodeBlockSlots } from "./context";
import DefaultPre from "./DefaultPre.vue";
import { createHighlighter } from "./highlighter";
import type { DynamicCodeblockProps } from "./index";

const props = withDefaults(defineProps<DynamicCodeblockProps>(), { wrapInSuspense: true });
const slots = defineSlots<CodeBlockSlots>();
// Created once, so a later change of the `highlighter` prop is ignored.
const instance = createHighlighter(props.highlighter);
const components = computed(() => ({ pre: DefaultPre, ...props.options?.components }));
</script>

<template>
  <Base
    :highlighter="instance"
    :components="components"
    :lang="lang"
    :code="code"
    :codeblock="codeblock"
    :wrap-in-suspense="wrapInSuspense"
  >
    <template v-if="slots.title" #title><slot name="title" /></template>
    <template v-if="slots.icon" #icon><slot name="icon" /></template>
    <template v-if="slots.actions" #actions="actions"
      ><slot name="actions" v-bind="actions"
    /></template>
  </Base>
</template>
