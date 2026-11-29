<script setup lang="ts">
import { computed } from "vue";
import { cardClassName, titleClassName } from "./classes";
import { getProtocolBinding } from "./protocols";
import { useBindings } from "./use-bindings";

/** The bindings of a message for the selected server. */
const props = defineProps<{ bindings: unknown }>();
const bindings = useBindings(() => props.bindings);
const className = `${cardClassName} hidden has-[dd]:block`;
const items = computed(() =>
  Array.from(bindings.value, ([protocol, binding]) => ({
    protocol,
    binding,
    definition: getProtocolBinding(protocol),
  })),
);
</script>

<template>
  <div v-for="{ protocol, binding, definition } in items" :key="protocol" :class="className">
    <p :class="titleClassName">{{ definition.label }}</p>
    <component :is="definition.Message" :binding="binding" />
  </div>
</template>
