<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { Rows3 } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { FieldRows, type FieldEntry } from "@vuesho/api-docs/ui/components/playground/fields";
import {
  FieldPanel,
  OverviewLayer,
  Section,
  useFieldStack,
} from "@vuesho/api-docs/ui/components/playground/panels";
import OperationSection from "./OperationSection.vue";
import VariablesSection from "./VariablesSection.vue";

/** The inputs of the request, whose nested variables open in panels, locked while subscribed. */
const props = defineProps<{ query: string; locked: boolean; class?: HTMLAttributes["class"] }>();
const emit = defineEmits<{
  "update:query": [query: string];
  /** Loads the selected example again. */
  reset: [];
}>();
const t = useTranslations({ note: "graphql playground" });
const fields = useFieldStack();
const onNavigate = fields.openNested([]);
const headersEntry: FieldEntry = {
  fieldName: ["headers"],
  name: "headers",
  schema: { type: "object", additionalProperties: { type: "string" } },
};
const className = computed(() => cn("@container grid min-h-0", props.class));
</script>

<template>
  <div :class="className">
    <OverviewLayer :covered="fields.stack.value.length > 0">
      <fieldset :disabled="locked" class="contents">
        <OperationSection
          :query="query"
          @update:query="(next) => emit('update:query', next)"
          @reset="emit('reset')"
        />
        <VariablesSection @navigate="onNavigate" />
        <Section :icon="Rows3" :title="t('Headers')">
          <FieldRows :entry="headersEntry" @navigate="onNavigate" />
        </Section>
      </fieldset>
    </OverviewLayer>
    <FieldPanel
      v-if="fields.stack.value.length > 0"
      :fields="fields"
      :root="t('Variables')"
      :disabled="locked"
    />
  </div>
</template>
