<script setup lang="ts">
import { computed, type PropType } from "vue";
import { stringifyFieldKey } from "@vuesho/stf";
import { FieldRows } from "../fields";
import Breadcrumbs from "./Breadcrumbs.vue";
import type { FieldStack } from "./field-stack";
import Panel from "./Panel.vue";

/**
 * The panel of the field open in `fields`. Its breadcrumbs go back to `root`, which is also a slot of the same name.
 */
const props = defineProps({
  fields: { type: Object as PropType<FieldStack>, required: true },
  root: { type: String, default: undefined },
  /** Locks the fields, while the breadcrumbs still navigate. */
  disabled: { type: Boolean, default: undefined },
});
defineSlots<{ root?: () => unknown }>();
const stack = computed(() => props.fields.stack.value);
const current = computed(() => stack.value[stack.value.length - 1]!);
const onNavigate = computed(() => props.fields.openNested(stack.value));
</script>

<template>
  <Panel :id="stringifyFieldKey(current.fieldName)" :motion="fields.motion.value">
    <template #nav>
      <Breadcrumbs
        :root="root"
        :stack="stack"
        :disabled="disabled"
        @navigate="(next, motion) => fields.navigate(next, motion)"
      >
        <template v-if="$slots.root" #root><slot name="root" /></template>
      </Breadcrumbs>
    </template>
    <FieldRows
      v-if="disabled === undefined"
      :entry="current"
      show-description
      @navigate="onNavigate"
    />
    <fieldset v-else :disabled="disabled" class="contents">
      <FieldRows :entry="current" show-description @navigate="onNavigate" />
    </fieldset>
  </Panel>
</template>
