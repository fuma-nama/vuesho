<script setup lang="ts">
import { inject, useAttrs, type FunctionalComponent, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { CodeBlock, Pre } from "../codeblock";
import { PropsKey, SlotsKey, type CodeBlockSlots } from "./context";

defineOptions({ inheritAttrs: false });
defineProps</* @vue-ignore */ HTMLAttributes>();

const attrs = useAttrs();
const extraProps = inject(PropsKey, undefined);
const slots = inject(SlotsKey, {});
// A template can't pass the props of a slot on to the slot of another component, so this renders it.
const Actions: FunctionalComponent<{
  actions: Parameters<NonNullable<CodeBlockSlots["actions"]>>[0];
}> = (props) => slots.actions?.(props.actions);
Actions.props = ["actions"];

/** Called while rendering, because attributes are not reactive. */
function codeblockProps() {
  const extra = extraProps?.value;
  return {
    ...attrs,
    ...extra,
    class: cn("my-0", attrs.class as string | undefined, extra?.class),
  };
}
</script>

<template>
  <CodeBlock v-bind="codeblockProps()">
    <template v-if="slots.title" #title><component :is="slots.title" /></template>
    <template v-if="slots.icon" #icon><component :is="slots.icon" /></template>
    <template v-if="slots.actions" #actions="actions"><Actions :actions="actions" /></template>
    <Pre><slot /></Pre>
  </CodeBlock>
</template>
