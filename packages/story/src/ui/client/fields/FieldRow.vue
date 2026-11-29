<script setup lang="ts">
import { computed } from "vue";
import { typeToString } from "@vuesho/story/type-tree";
import { useFieldType } from "./field-type";
import NavRow from "./NavRow.vue";
import { isNested } from "./shared";
import type { FieldEntry } from "./types";
import ValueRow from "./ValueRow.vue";

const props = defineProps<{ entry: FieldEntry }>();
const emit = defineEmits<{ navigate: []; remove: [] }>();
const { node, selector } = useFieldType(
  () => props.entry.fieldName,
  () => props.entry.node,
);
// The unions of an object or an array are selected in its own panel.
const nested = computed(() => isNested(node.value));
</script>

<template>
  <NavRow
    v-if="nested"
    :name="entry.name"
    :field-name="entry.fieldName"
    :type="typeToString(node)"
    :required="!entry.removal"
    @navigate="emit('navigate')"
  />
  <ValueRow
    v-else-if="node.type !== 'never'"
    :name="entry.name"
    :field-name="entry.fieldName"
    :node="node"
    :removal="entry.removal"
    :selector="selector"
    @remove="emit('remove')"
  />
</template>
