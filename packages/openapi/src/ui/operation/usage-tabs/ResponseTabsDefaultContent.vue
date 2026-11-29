<script setup lang="ts">
import { computed, shallowRef, type PropType } from "vue";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import { SwitchRoot, SwitchThumb } from "reka-ui";
import { getRaw } from "@vuesho/api-docs/json-schema";
import {
  cardCodeBlock,
  exampleCardClassName,
  ExampleHeader,
  ExampleSelect,
} from "@vuesho/api-docs/ui/components/example";
import { useOpenAPI, type ResponseTab } from "@vuesho/openapi/client";
import { ClientCodeBlock } from "../../components/codeblock";
import { Markdown } from "../../components/markdown";

const props = defineProps({
  tabs: { type: Array as PropType<ResponseTab[]>, required: true },
});
const t = useTranslations({ note: "operation page" });
const openapi = useOpenAPI();
const code = shallowRef(props.tabs[0]!.code);
const index = shallowRef(0);
const showSchema = shallowRef(false);
const tab = computed(() => props.tabs.find((item) => item.code === code.value) ?? props.tabs[0]!);
const examples = computed(() => tab.value.examples ?? []);
const example = computed(() => examples.value.at(index.value));
const schema = computed(() => {
  const { mediaType, response } = tab.value;
  const media = mediaType ? openapi.value.doc.resolve(response.content?.[mediaType]) : undefined;
  return media?.schema ?? media?.itemSchema;
});
const captioned = computed(
  () =>
    example.value !== undefined &&
    (examples.value.length > 1 || example.value.description !== undefined),
);
const text = computed(() => {
  if (showSchema.value && schema.value !== undefined)
    // The schema shows as written in the document, with its `$ref`s.
    return JSON.stringify(openapi.value.doc.resolve(schema.value), (_, value) => getRaw(value), 2);
  if (example.value) return JSON.stringify(example.value.sample, null, 2);
});
const captionedCodeBlock = { ...cardCodeBlock, viewportProps: { class: "min-h-0 pt-2" } };
const cardClass = cn("mb-4", exampleCardClassName);
</script>

<template>
  <div :class="cardClass">
    <ExampleHeader :title="t('Example Response')" :copy="text">
      <label v-if="schema !== undefined" class="me-2 flex shrink-0 items-center gap-2">
        {{ t("Schema") }}
        <SwitchRoot
          v-model="showSchema"
          class="inline-flex h-4 w-7 shrink-0 items-center rounded-full bg-fd-accent p-0.5 transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring data-[state=checked]:bg-fd-primary motion-reduce:transition-none"
        >
          <SwitchThumb
            class="size-3 rounded-full bg-fd-muted-foreground transition-[translate,background-color] duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] data-[state=checked]:translate-x-3 data-[state=checked]:bg-fd-primary-foreground motion-reduce:transition-none"
          />
        </SwitchRoot>
      </label>
      <ExampleSelect
        :items="tabs.map((item) => ({ value: item.code, label: item.code }))"
        :value="tab.code"
        :aria-label="t('Response status')"
        @update:value="
          (v) => {
            code = v;
            index = 0;
          }
        "
      />
    </ExampleHeader>
    <ClientCodeBlock
      v-if="showSchema && schema !== undefined"
      lang="json"
      :code="text!"
      :codeblock="cardCodeBlock"
    />
    <template v-else-if="example">
      <div v-if="captioned" class="shrink-0 px-4 pt-2.5">
        <ExampleSelect
          v-if="examples.length > 1"
          :items="examples.map((item, i) => ({ value: String(i), label: item.label }))"
          :value="String(index)"
          :aria-label="t('Example')"
          align="start"
          class="-ms-2"
          @update:value="(v) => (index = Number(v))"
        />
        <div
          v-if="example.description"
          class="prose prose-xs prose-no-margin text-fd-muted-foreground"
        >
          <Markdown :md="example.description" />
        </div>
      </div>
      <ClientCodeBlock
        lang="json"
        :code="text!"
        :codeblock="captioned ? captionedCodeBlock : cardCodeBlock"
      />
    </template>
    <div v-else class="px-4 py-3 text-sm text-fd-muted-foreground">{{ t("Empty") }}</div>
  </div>
</template>
