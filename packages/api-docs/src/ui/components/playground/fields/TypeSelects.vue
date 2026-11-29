<script setup lang="ts">
import type { PropType } from "vue";
import type { TypeSelector } from "./shared";
import TypeSelect from "./TypeSelect.vue";

/** The selectors of the type of a field, from the outer union to the inner one. */
defineProps({ selectors: { type: Array as PropType<TypeSelector[]>, required: true } });
</script>

<template>
  <TypeSelect
    v-for="(selector, i) in selectors"
    :key="i"
    :value="selector.value"
    :options="selector.options"
    @change="selector.onChange"
  />
</template>
