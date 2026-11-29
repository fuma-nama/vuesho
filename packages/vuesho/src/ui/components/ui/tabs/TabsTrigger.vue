<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch, type ButtonHTMLAttributes } from "vue";
import { TabsTrigger as Trigger } from "reka-ui";
import { useTabContext } from "./context";

const props = defineProps<{ value: string } & /* @vue-ignore */ ButtonHTMLAttributes>();
const { triggers } = useTabContext();

// A trigger counts while it is mounted, in the browser, under its current value.
onMounted(() => {
  watch(
    () => props.value,
    (value, previous) => {
      if (previous !== undefined) triggers.delete(previous);
      triggers.add(value);
    },
    { immediate: true },
  );
});
onBeforeUnmount(() => triggers.delete(props.value));
</script>

<template>
  <Trigger :value="value">
    <slot />
  </Trigger>
</template>
