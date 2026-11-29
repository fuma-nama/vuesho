<script setup lang="ts">
import { useId } from "vue";
import CellSelect from "./CellSelect.vue";
import Row from "./Row.vue";
import type { CellSelectItem } from "./shared";

defineProps<{
  name: string;
  items: CellSelectItem[];
  value: string | null;
  placeholder?: string;
}>();
const emit = defineEmits<{ "update:value": [value: string] }>();
const id = useId();
</script>

<template>
  <Row :name="name" :html-for="id">
    <CellSelect
      :id="id"
      :items="items"
      :value="value"
      :placeholder="placeholder"
      @update:value="(next) => emit('update:value', next)"
    />
  </Row>
</template>
