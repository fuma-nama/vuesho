<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { Route, SlidersHorizontal } from "../../icons";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { FieldRow, type FieldEntry } from "@vuesho/api-docs/ui/components/playground/fields";
import {
  FieldPanel,
  OverviewLayer,
  Section,
  useFieldStack,
} from "@vuesho/api-docs/ui/components/playground/panels";
import type { PlaygroundTransport } from "@vuesho/asyncapi/playground";
import AuthSection from "./AuthSection.vue";
import { useConnectionInputs } from "./inputs";

/** The inputs of the connection, whose nested fields of the query open in panels, locked while connected. */
const props = defineProps<{
  disabled: boolean;
  transport?: PlaygroundTransport;
  class?: HTMLAttributes["class"];
}>();
const t = useTranslations({ note: "playground" });
const tPage = useTranslations({ note: "operation page" });
const inputs = useConnectionInputs();
const fields = useFieldStack();
const onNavigate = fields.openNested([]);
const className = computed(() => cn("@container grid min-h-0", props.class));

function authTitle(i: number) {
  if (inputs.value.auth.length <= 1) return t("Authorization");
  return i === 0 ? tPage("To connect to the server") : tPage("To perform the operation");
}

function parameterEntry(name: string, schema: FieldEntry["schema"]): FieldEntry {
  return { fieldName: ["parameters", name], name, schema };
}
</script>

<template>
  <div :class="className">
    <OverviewLayer :covered="fields.stack.value.length > 0">
      <fieldset :disabled="disabled" class="contents">
        <AuthSection
          v-for="(items, i) in inputs.auth"
          :key="i"
          :title="authTitle(i)"
          :items="items"
          :transport="transport"
          @navigate="onNavigate"
        />
        <Section
          v-if="inputs.parameters.length > 0"
          :icon="Route"
          :title="t('Parameters')"
          :count="inputs.parameters.length"
        >
          <FieldRow
            v-for="{ name, schema } in inputs.parameters"
            :key="name"
            :entry="parameterEntry(name, schema)"
            required
            @navigate="onNavigate(parameterEntry(name, schema), [parameterEntry(name, schema)])"
          />
        </Section>
        <Section
          v-if="inputs.query.length > 0"
          :icon="SlidersHorizontal"
          :title="t('Query')"
          :count="inputs.query.length"
        >
          <FieldRow
            v-for="entry in inputs.query"
            :key="entry.name"
            :entry="entry"
            :required="!entry.removal"
            @navigate="onNavigate(entry, inputs.query)"
          />
        </Section>
      </fieldset>
    </OverviewLayer>
    <FieldPanel
      v-if="fields.stack.value.length > 0"
      :fields="fields"
      :root="t('Query')"
      :disabled="disabled"
    />
  </div>
</template>
