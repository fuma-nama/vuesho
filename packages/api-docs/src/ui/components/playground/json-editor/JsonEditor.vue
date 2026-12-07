<script setup lang="ts">
import { shallowRef, useTemplateRef, watch, watchPostEffect, type PropType } from "vue";
import { useDataEngine, useFieldValue, type FieldKey } from "@vuesho/stf";

const props = defineProps({
  fieldName: { type: Array as PropType<FieldKey>, required: true },
});
const engine = useDataEngine();
const [value] = useFieldValue(() => props.fieldName);
const draft = shallowRef({ value: value.value, text: formatJson(value.value), error: "" });
watch(value, (next) => {
  if (draft.value.value !== next) draft.value = { value: next, text: formatJson(next), error: "" };
});

const textarea = useTemplateRef("textarea");
watchPostEffect(() => textarea.value?.setCustomValidity(draft.value.error));

function onInput(event: Event) {
  const text = (event.target as HTMLTextAreaElement).value;
  try {
    const parsed: unknown = JSON.parse(text);
    draft.value = { value: parsed, text, error: "" };
    engine.value.update(props.fieldName, parsed);
  } catch (err) {
    draft.value = { ...draft.value, text, error: err instanceof Error ? err.message : "" };
  }
}

function formatJson(value: unknown): string {
  return JSON.stringify(value ?? {}, null, 2);
}
</script>

<template>
  <div class="flex flex-col">
    <textarea
      ref="textarea"
      aria-label="JSON"
      data-json-editor=""
      :value="draft.text"
      spellcheck="false"
      class="min-h-60 w-full resize-none bg-transparent px-4 py-3 font-mono text-[0.8125rem] leading-relaxed outline-hidden field-sizing-content"
      @input="onInput"
    />
    <p v-if="draft.error" class="border-t px-4 py-2 font-mono text-xs text-red-400">
      {{ draft.error }}
    </p>
  </div>
</template>
