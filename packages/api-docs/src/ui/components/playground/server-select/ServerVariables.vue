<script setup lang="ts">
import { onBeforeUnmount, type PropType } from "vue";
import { StfProvider, useListener, useStf } from "@vuesho/stf";
import { useTranslations } from "vuesho/ui/translate";
import type { ServerVariable } from "./types";
import VariableInput from "./VariableInput.vue";

/**
 * Edits the variables of the selected server, which apply once typing stops. Key it by the server.
 */
const props = defineProps({
  defaultValues: { type: Object as PropType<Record<string, string>>, required: true },
  variables: { type: Object as PropType<Record<string, ServerVariable>>, required: true },
});
const emit = defineEmits<{ change: [values: Record<string, string>] }>();
const t = useTranslations({ note: "playground server select" });
const stf = useStf({
  defaultValues: () => structuredClone(props.defaultValues),
});
let timer: number | undefined;
useListener({
  stf,
  onUpdate() {
    window.clearTimeout(timer);
    timer = window.setTimeout(
      () => emit("change", stf.dataEngine.getData() as Record<string, string>),
      300,
    );
  },
});
// The edits not applied yet belong to this server, so they go away with it.
onBeforeUnmount(() => window.clearTimeout(timer));
</script>

<template>
  <StfProvider :value="stf">
    <div class="mt-1 flex flex-col gap-2.5 border-t px-2.5 pt-2.5 pb-2">
      <p class="text-xs font-medium text-fd-muted-foreground">{{ t("Variables") }}</p>
      <div
        v-for="(variable, key) in variables"
        :key="key"
        class="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3"
      >
        <label :for="`server-${key}`" class="min-w-0">
          <span class="block truncate font-mono text-[0.8125rem]">{{ key }}</span>
          <span v-if="variable.description" class="block text-xs text-fd-muted-foreground">
            {{ variable.description }}
          </span>
        </label>
        <VariableInput :field-name="String(key)" :variable="variable" />
      </div>
    </div>
  </StfProvider>
</template>
