<script setup lang="ts">
import { computed, type PropType } from "vue";
import { isPlainObject } from "@vuesho/stf";
import { stringifyFieldKey, useFieldValue, type FieldKey } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import FieldCard from "./FieldCard.vue";
import Row from "./Row.vue";
import { fieldConstraints, type Schema } from "./shared";
import TypePill from "./TypePill.vue";

/** An object or array, opened in its own panel. `type` is also a slot, and `action` is a slot. */
const props = defineProps({
  name: { type: String, required: true },
  type: { type: String, default: undefined },
  required: { type: Boolean, default: false },
  marked: { type: Boolean, default: undefined },
  description: { type: String, default: undefined },
  fieldName: { type: Array as PropType<FieldKey>, required: true },
  field: { type: Object as PropType<Schema>, required: true },
});
const emit = defineEmits<{ navigate: [] }>();
const slots = defineSlots<{ type?: () => unknown; action?: () => unknown }>();
const t = useTranslations({ note: "playground" });
const tSchema = useTranslations({ note: "schema UI" });
const id = computed(() => stringifyFieldKey(props.fieldName));
const constraints = computed(() => fieldConstraints(props.field, tSchema));
const [preview] = useFieldValue(() => props.fieldName, {
  compute(value): string | null {
    if (Array.isArray(value)) {
      if (value.length === 0) return "[]";
      return value.length === 1
        ? t("1 item")
        : t("{count} items", { variables: { count: String(value.length) } });
    }
    if (!isPlainObject(value)) return null;
    const keys = Object.keys(value);
    if (keys.length === 0) return "{}";
    return `{ ${keys.slice(0, 3).join(", ")}${keys.length > 3 ? ", …" : ""} }`;
  },
});
</script>

<template>
  <Row :name="name" :required="marked ?? required" :html-for="id">
    <template v-if="description || constraints.length > 0" #info>
      <FieldCard
        :name="name"
        :field="field"
        :description="description"
        :constraints="constraints"
      />
    </template>
    <template #aside>
      <TypePill :type="type">
        <template v-if="slots.type" #type><slot name="type" /></template>
        <template v-if="slots.action" #action><slot name="action" /></template>
      </TypePill>
    </template>
    <button
      :id="id"
      type="button"
      class="flex min-w-0 flex-1 items-center px-3 text-start outline-hidden"
      @click="emit('navigate')"
    >
      <span v-if="preview !== null" class="truncate font-mono text-xs">{{ preview }}</span>
      <span v-else class="text-fd-muted-foreground/70">{{ t("Not set") }}</span>
    </button>
  </Row>
</template>
