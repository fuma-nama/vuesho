<script setup lang="ts">
import { computed, h, type PropType } from "vue";
import { KeyRound, PlusIcon } from "../../../icons";
import { cn } from "cn";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { useTranslations } from "vuesho/ui/translate";
import { stringifyFieldKey } from "@vuesho/stf";
import { Section } from "@vuesho/api-docs/ui/components/playground/panels";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vuesho/api-docs/ui/components/select";
import type { PlaygroundAuth } from "@vuesho/openapi/playground";
import AuthFieldProvider from "./AuthFieldProvider.vue";
import type { AuthTarget } from "./context";

const props = defineProps({
  auth: { type: Object as PropType<PlaygroundAuth>, required: true },
});
const emit = defineEmits<{ authorize: [target: AuthTarget] }>();
const t = useTranslations({ note: "playground" });
const items = computed(() =>
  props.auth.requirements.value.map((requirement, i) => ({
    value: i,
    label: () =>
      h(
        "span",
        { class: "inline-flex items-center gap-1 font-mono" },
        requirement.flatMap((item, j) => [
          j > 0 ? h(PlusIcon, { class: "size-3 text-fd-muted-foreground" }) : null,
          h(
            "span",
            { class: cn(item.scheme.deprecated && "text-fd-muted-foreground line-through") },
            item.id,
          ),
        ]),
      ),
  })),
);
</script>

<template>
  <Section :icon="KeyRound" :title="t('Authorization')">
    <template #actions>
      <Select
        v-if="items.length > 1"
        :items="items"
        :value="auth.selected.value"
        @update:value="(v) => v !== null && auth.select(v as number)"
      >
        <SelectTrigger
          class="h-7 w-auto max-w-60 -me-3 gap-1.5 border-0 bg-transparent px-2 text-xs hover:bg-fd-accent focus:ring-0 focus-visible:ring-2"
        >
          <SelectValue class="truncate" />
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem v-for="{ value, label } in items" :key="value" :value="value" class="text-xs">
            <RenderNode :node="label" />
          </SelectItem>
        </SelectContent>
      </Select>
      <span v-else class="truncate text-xs text-fd-muted-foreground">
        <RenderNode :node="items[0]?.label" />
      </span>
    </template>
    <AuthFieldProvider
      v-for="field in auth.fields.value"
      :key="stringifyFieldKey(field.fieldName)"
      :field="field"
      @authorize="(target) => emit('authorize', target)"
    />
  </Section>
</template>
