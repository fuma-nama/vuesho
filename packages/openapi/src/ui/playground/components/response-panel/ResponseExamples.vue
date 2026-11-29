<script setup lang="ts">
import { computed, h, shallowRef } from "vue";
import { SendHorizontal } from "../../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { ExampleSelect } from "@vuesho/api-docs/ui/components/example";
import {
  PanelHeader,
  panelCodeBlock,
  Placeholder,
} from "@vuesho/api-docs/ui/components/playground/panels";
import { Segmented, SegmentedList, SegmentedPanel } from "@vuesho/api-docs/ui/components/segmented";
import { useResponseExamples } from "@vuesho/openapi/client";
import { ClientCodeBlock } from "../../../components/codeblock";
import { Markdown } from "../../../components/markdown";

const t = useTranslations({ note: "playground" });
const tabs = useResponseExamples();
const code = shallowRef<string>();
const selected = shallowRef(0);
const tab = computed(() => tabs.value.find((item) => item.code === code.value) ?? tabs.value[0]);
const examples = computed(() => tab.value?.examples ?? []);
const example = computed(() => examples.value[selected.value]);
const exampleItems = computed(() =>
  examples.value.map((item, i) => ({ value: String(i), label: item.label })),
);
const tabItems = computed(() =>
  tabs.value.map((item) => ({
    value: item.code,
    label: () => h("span", { class: "font-mono" }, item.code),
  })),
);

function onValueChange(value: string | number) {
  code.value = String(value);
  selected.value = 0;
}
// Without an example, the description already says what the response is.
</script>

<template>
  <Placeholder v-if="!tab" :icon="SendHorizontal">
    {{ t("Send a request to see its response.") }}
  </Placeholder>
  <Segmented
    v-else
    :model-value="tab.code"
    class="flex min-h-0 flex-1 flex-col"
    @update:model-value="onValueChange"
  >
    <PanelHeader class="border-b-0">
      <span class="me-auto text-[0.8125rem] font-medium">{{ t("Response") }}</span>
      <ExampleSelect
        v-if="examples.length > 1"
        :items="exampleItems"
        :value="String(selected)"
        @update:value="(v) => (selected = Number(v))"
      />
      <SegmentedList
        class="max-w-1/2 shrink-0 overflow-x-auto [scrollbar-width:none]"
        :items="tabItems"
      />
    </PanelHeader>
    <div
      v-if="tab.response.description"
      class="prose prose-xs prose-no-margin -mt-1 px-4 pb-2.5 text-fd-muted-foreground"
    >
      <Markdown :md="tab.response.description" />
    </div>
    <SegmentedPanel
      :key="tab.code"
      :value="tab.code"
      class="flex min-h-0 flex-1 flex-col overflow-auto"
    >
      <div v-if="example" class="min-h-0 flex-1 border-t">
        <ClientCodeBlock
          lang="json"
          :code="JSON.stringify(example.sample, null, 2)"
          :codeblock="panelCodeBlock"
        />
      </div>
      <p
        v-else-if="!tab.response.description"
        class="border-t p-4 text-sm text-fd-muted-foreground"
      >
        {{ t("No example available.") }}
      </p>
    </SegmentedPanel>
  </Segmented>
</template>
