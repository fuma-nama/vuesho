<script setup lang="ts">
import { onMounted, shallowRef, useTemplateRef } from "vue";
import ClientOnly from "./ClientOnly.vue";
import type { GraphViewProps } from "./index";

defineProps<GraphViewProps>();
const container = useTemplateRef<HTMLDivElement>("container");
const mount = shallowRef(false);
onMounted(() => {
  mount.value = true;
});
</script>

<template>
  <div
    ref="container"
    class="relative border h-[600px] [&_canvas]:size-full rounded-xl overflow-hidden bg-fd-background [--node-color:var(--color-purple-300)]"
  >
    <ClientOnly v-if="mount" :graph="graph" :container-ref="container" />
  </div>
</template>
