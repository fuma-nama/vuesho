<script setup lang="ts">
import { provide, shallowRef } from "vue";
import { useSchemaUI } from "@vuesho/api-docs/json-schema";
import { Collapsible, CollapsibleContent } from "../../collapsible";
import { TypeKey } from "./context";
import ObjectProperty from "./ObjectProperty.vue";
import SchemaCard from "./SchemaCard.vue";

defineProps<{ id: string; name: string; type: string; required: boolean }>();
defineSlots<{ actions?: () => unknown }>();
const { refs, path, open, back } = useSchemaUI();
// `path` is kept while the card collapses.
const collapsed = shallowRef(false);

function isExpanded(name: string, $ref: string) {
  return !collapsed.value && path.value[1]?.name === name && path.value[1].$ref === $ref;
}

provide(TypeKey, {
  isExpanded,
  open(name, $ref) {
    if (isExpanded(name, $ref)) {
      collapsed.value = true;
      return;
    }
    collapsed.value = false;
    back(0);
    open(name, $ref);
  },
});
</script>

<template>
  <ObjectProperty :id="id" :name="name" :type="type" :required="required" :parent-index="0">
    <template #actions><slot name="actions" /></template>
    <Collapsible v-if="refs[type]!.type !== 'primitive'" :open="!collapsed && path.length > 1">
      <!-- A scroll container would drop the scroll margin of the card header, and `flow-root` keeps the card margin inside. -->
      <CollapsibleContent class="flow-root overflow-clip">
        <SchemaCard :from="1" class="mt-2.5" />
      </CollapsibleContent>
    </Collapsible>
  </ObjectProperty>
</template>
