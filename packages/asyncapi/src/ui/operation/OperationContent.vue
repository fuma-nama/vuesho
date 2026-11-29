<script setup lang="ts">
import { computed, defineAsyncComponent } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";
import { useOperation, useRenderContext } from "@vuesho/asyncapi/client";
import { ProtocolSection } from "../bindings";
import { Heading } from "../components/heading";
import { Markdown } from "../components/markdown";
import { AuthSection } from "./auth";
import { ConnectionBar } from "./connection";
import { MessageList } from "./messages";
import { ParametersSection } from "./parameters";
import { ReplySection } from "./reply";
import { ExternalDocs, SectionHeader } from "./section";
import { CodeUsages } from "./usage";
import DefaultOperationLayout from "./DefaultOperationLayout.vue";

// The playground loads lazily, and the connection bar shows meanwhile.
const PlaygroundClient = defineAsyncComponent({
  loader: () => import("../playground").then((mod) => mod.PlaygroundClient),
  loadingComponent: ConnectionBar,
  delay: 0,
});

const props = defineProps<{ showTitle?: boolean; showDescription?: boolean; anchor?: string }>();
const t = useTranslations({ note: "operation page" });
const ctx = useRenderContext();
const info = useOperation();
// The channel describes what its operations share, unless the operation repeats it.
const channelDescription = computed(() =>
  info.value.channel.description !== info.value.description
    ? info.value.channel.description
    : undefined,
);
const hasText = computed(
  () => (props.showDescription && info.value.description) || channelDescription.value,
);
const headingLevel = computed(() => (props.showTitle ? 3 : 2));
const layout = computed(() => ctx.components.OperationLayout ?? DefaultOperationLayout);
// The segments are unique when a page has several operations, and the heading of an operation is the anchor of the
// operation itself.
const segments = computed(() => [props.anchor ?? info.value.title]);
</script>

<template>
  <AnchorSection :segments="showTitle ? segments : []">
    <component :is="layout" :operation="info.operation" :action="info.action">
      <template #header>
        <Heading v-if="showTitle" id="" :depth="2" class="mt-0! mb-4">{{ info.title }}</Heading>
      </template>
      <template #connection>
        <ConnectionBar v-if="ctx.playground?.enabled === false" />
        <PlaygroundClient v-else />
      </template>
      <template #description>
        <div v-if="hasText || info.operation.externalDocs" class="my-6 flex flex-col gap-3">
          <div v-if="hasText" class="prose-no-margin">
            <Markdown v-if="showDescription && info.description" :md="info.description" />
            <Markdown v-if="channelDescription" :md="channelDescription" />
          </div>
          <ExternalDocs :docs="info.operation.externalDocs" />
        </div>
      </template>
      <template #usage><CodeUsages /></template>
      <template #auth-schemes><AuthSection :heading-level="headingLevel" /></template>
      <template #parameters><ParametersSection :heading-level="headingLevel" /></template>
      <template #messages>
        <template v-if="info.messages.length > 0">
          <SectionHeader id="messages" :depth="headingLevel" :title="t('Messages')" />
          <MessageList id="messages" :messages="info.messages" :heading-level="headingLevel + 1" />
        </template>
      </template>
      <template #reply>
        <ReplySection v-if="info.reply" :reply="info.reply" :heading-level="headingLevel" />
      </template>
      <template #bindings><ProtocolSection :heading-level="headingLevel" /></template>
    </component>
  </AnchorSection>
</template>
