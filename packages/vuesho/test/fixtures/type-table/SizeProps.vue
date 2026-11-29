<!-- A table of props as a page writes it, with the slots of its fields in templates (`test/ui/type-table.test.ts`). -->
<script setup lang="ts">
import { TypeTable } from "../../../src/ui/components/type-table";

const type = {
  size: {
    type: "number",
    description: "The size.",
    typeDescription: "number | undefined",
    parameters: [
      { name: "a", description: "The a." },
      { name: "b", description: "The b." },
    ],
    required: true,
  },
};
</script>

<template>
  <TypeTable id="type-table-props" :type="type">
    <template #size.description>The size of the <a href="/box">box</a>.</template>
    <template #size.default><code>1</code></template>
    <template #size.parameters.a><strong>First.</strong></template>
    <template #other.description>Other.</template>
  </TypeTable>
</template>
