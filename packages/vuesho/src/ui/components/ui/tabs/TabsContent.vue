<script setup lang="ts">
import {
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
  watch,
  type ComponentPublicInstance,
  type HTMLAttributes,
} from "vue";
import { TabsContent as Content } from "reka-ui";
import { useTabContext } from "./context";

// `id` is the tab's URL hash. The panel keeps the primitive's id, which the triggers point `aria-controls` at.
const props = defineProps<{ value: string; id?: string } & /* @vue-ignore */ HTMLAttributes>();
const { valueToIdMap, panels } = useTabContext();
const contentRef = useTemplateRef<ComponentPublicInstance>("content");
const getElement = () => {
  const element: unknown = contentRef.value?.$el;
  return element instanceof HTMLElement ? element : undefined;
};

watch(
  () => [props.value, props.id] as const,
  ([value, id]) => {
    if (id) valueToIdMap.set(value, id);
  },
  { immediate: true },
);

// A panel counts while it is mounted, in the browser, under its current value.
onMounted(() => {
  watch(
    () => props.value,
    (value, previous) => {
      if (previous !== undefined) panels.delete(previous);
      panels.set(value, getElement);
    },
    { immediate: true },
  );
});
onBeforeUnmount(() => panels.delete(props.value));
</script>

<template>
  <Content ref="content" :value="value">
    <slot />
  </Content>
</template>
