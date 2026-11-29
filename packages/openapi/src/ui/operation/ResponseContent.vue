<script setup lang="ts">
import { computed, h, type PropType } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { AnchorSection, useAnchorLink } from "@vuesho/api-docs/ui/auto-anchor";
import { SegmentedPanel } from "@vuesho/api-docs/ui/components/segmented";
import { SelectTab, SelectTabs, SelectTabTrigger } from "@vuesho/api-docs/ui/components/select-tab";
import type { OperationResponse } from "@vuesho/openapi/client";
import { Markdown } from "../components/markdown";
import MediaContent from "./MediaContent.vue";

const props = defineProps({
  item: { type: Object as PropType<OperationResponse>, required: true },
});
const emit = defineEmits<{ link: [] }>();
const t = useTranslations({ note: "operation page" });
const segments = computed(() => ["response", props.item.status]);
const anchorRef = useAnchorLink(segments, () => emit("link"));
const items = computed(() =>
  Object.keys(props.item.content).map((mediaType) => ({
    label: () => h("code", mediaType),
    value: mediaType,
  })),
);
</script>

<template>
  <SegmentedPanel :value="item.status" as-child>
    <div :ref="anchorRef">
      <AnchorSection :segments="segments">
        <SelectTabs :default-value="items[0]?.value">
          <div
            v-if="item.response.description"
            class="mb-3 prose-no-margin text-fd-muted-foreground"
          >
            <Markdown :md="item.response.description" />
          </div>
          <SelectTab
            v-for="(media, mediaType) in item.content"
            :key="mediaType"
            :value="mediaType"
            :anchor-segments="[mediaType]"
          >
            <MediaContent :schema="media.schema">
              <template #selector>
                <SelectTabTrigger :aria-label="t('Media type')" :items="items" />
              </template>
            </MediaContent>
          </SelectTab>
        </SelectTabs>
      </AnchorSection>
    </div>
  </SegmentedPanel>
</template>
