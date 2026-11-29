<script setup lang="ts">
import { computed, shallowRef, type PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { Segmented, SegmentedList } from "@vuesho/api-docs/ui/components/segmented";
import type { OperationResponse } from "@vuesho/openapi/client";
import ResponseContent from "./ResponseContent.vue";
import SectionHeader from "./SectionHeader.vue";

const props = defineProps({
  responses: { type: Array as PropType<OperationResponse[]>, required: true },
  headingLevel: { type: Number, required: true },
});
const t = useTranslations({ note: "operation page" });
const selected = shallowRef(props.responses[0]!.status);
const items = computed(() =>
  props.responses.map((item) => ({ value: item.status, label: item.status })),
);
</script>

<template>
  <Segmented v-model="selected" class="mt-10 first:mt-0">
    <SectionHeader id="response-body" :depth="headingLevel" :title="t('Response Body')">
      <SegmentedList
        class="max-w-full overflow-x-auto font-mono [scrollbar-width:none]"
        :items="items"
      />
    </SectionHeader>
    <ResponseContent
      v-for="item in responses"
      :key="item.status"
      :item="item"
      @link="selected = item.status"
    />
  </Segmented>
</template>
