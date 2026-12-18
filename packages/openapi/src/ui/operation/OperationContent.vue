<script setup lang="ts">
import { computed, defineAsyncComponent, h, type Component } from "vue";
import { Plus } from "../icons";
import { useTranslations } from "vuesho/ui/translate";
import { Callout } from "vuesho/ui/components/callout";
import { AnchorSection } from "@vuesho/api-docs/ui/auto-anchor";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import { SelectTab, SelectTabs, SelectTabTrigger } from "@vuesho/api-docs/ui/components/select-tab";
import type { JsonSchema } from "@vuesho/api-docs/json-schema";
import type { OperationParameter } from "@vuesho/openapi/client";
import { useOpenAPI, useOperation, useRenderContext } from "@vuesho/openapi/client";
import { EndpointBar } from "../components/endpoint";
import { Heading } from "../components/heading";
import { Markdown } from "../components/markdown";
import { SchemaUI } from "../components/schema";
import { RequestTabs, UsageTabs } from "./usage-tabs";
import AuthScheme from "./AuthScheme.vue";
import Callback from "./Callback.vue";
import DefaultOperationLayout from "./DefaultOperationLayout.vue";
import DefaultWebhookLayout from "./DefaultWebhookLayout.vue";
import MediaContent from "./MediaContent.vue";
import OperationEndpoint from "./OperationEndpoint.vue";
import ResponseSection from "./ResponseSection.vue";
import SectionHeader from "./SectionHeader.vue";

const PlaygroundClient = defineAsyncComponent({
  loader: () => import("../playground/client").then((mod) => mod.default),
  loadingComponent: OperationEndpoint,
  delay: 0,
});

const props = defineProps<{
  showTitle: boolean;
  showDescription: boolean;
  headingLevel: number;
}>();
const t = useTranslations({ note: "operation page" });
const openapi = useOpenAPI();
const ctx = useRenderContext();
const info = useOperation();
const level = computed(() => (props.showTitle ? props.headingLevel + 1 : props.headingLevel));

const bodyItems = computed(() =>
  Object.keys(info.value.requestBody?.content ?? {}).map((mediaType) => ({
    label: () => h("code", mediaType),
    value: mediaType,
  })),
);

function parameterLabel(location: string): string {
  return location === "path"
    ? t("Path Parameters")
    : location === "query"
      ? t("Query Parameters")
      : location === "header"
        ? t("Header Parameters")
        : t("Cookie Parameters");
}

const parameters = computed(() =>
  info.value.parameters.map(({ in: location, items }) => ({
    location,
    items: items.flatMap((param) => {
      const root = getParameterRoot(param);
      return root === undefined ? [] : [{ param, root }];
    }),
  })),
);

function getParameterRoot(param: OperationParameter): JsonSchema | undefined {
  const { resolve } = openapi.value.doc;
  const raw =
    param.schema ?? (resolve(Object.values(param.content ?? {})[0])?.schema as typeof param.schema);
  if (raw == null) return;

  const schema = resolve(raw);
  return typeof schema === "object"
    ? {
        ...schema,
        description: param.description ?? schema.description,
        deprecated: (param.deprecated ?? false) || (schema.deprecated ?? false),
      }
    : schema;
}

const securityItems = computed(() =>
  info.value.security.map((requirement, i) => ({
    value: String(i),
    label: () =>
      h(
        "code",
        { class: "flex min-w-0 items-center gap-1" },
        requirement.flatMap(({ key, scopes }, j) => [
          j > 0 ? h(Plus, { class: "size-3 shrink-0 text-fd-muted-foreground" }) : null,
          h("span", { class: "truncate" }, [
            key,
            scopes.length > 0
              ? h("span", { class: "text-fd-muted-foreground" }, ` ${scopes.join(", ")}`)
              : null,
          ]),
        ]),
      ),
  })),
);

const playground = computed(() => {
  const { enabled = true, ...options } = ctx.playground ?? {};
  return enabled && canFetch(info.value.method) ? options : undefined;
});
const layout = computed<Component>(() =>
  info.value.type === "operation"
    ? (ctx.components.OperationLayout ?? DefaultOperationLayout)
    : (ctx.components.WebhookLayout ?? DefaultWebhookLayout),
);

function canFetch(method: string): boolean {
  try {
    // Upper case like the fetcher sends it, since undici warns about a lowercase `patch`.
    new Request("http://localhost", { method: method.toUpperCase() });
    return true;
  } catch {
    return false;
  }
}
</script>

<template>
  <component
    :is="layout"
    :path="info.path"
    :operation="info.operation"
    :method="info.method"
    :path-item="info.pathItem"
  >
    <template #header>
      <div v-if="showTitle" class="mb-4 flex gap-2 items-center justify-between">
        <Heading :id="info.title" :depth="headingLevel" class="my-0!">{{ info.title }}</Heading>
        <Badge v-if="info.operation.deprecated" color="yellow" class="text-xs not-prose">
          {{ t("Deprecated") }}
        </Badge>
      </div>
      <Callout
        v-else-if="info.operation.deprecated"
        type="warn"
        :title="t('Deprecated')"
        class="mt-0!"
      />
    </template>
    <template #description>
      <Markdown v-if="showDescription && info.description" :md="info.description" />
    </template>
    <template #auth-schemes>
      <SelectTabs v-if="info.security.length > 0" :default-value="securityItems[0]!.value">
        <SectionHeader id="authorization" :depth="level" :title="t('Authorization')" />
        <div class="overflow-hidden rounded-xl border bg-fd-card">
          <div class="flex h-9 items-center border-b ps-1.5 pe-1 text-[0.8125rem] not-prose">
            <SelectTabTrigger :aria-label="t('Security scheme')" :items="securityItems" />
          </div>
          <SelectTab
            v-for="(requirement, i) in info.security"
            :key="i"
            :value="securityItems[i]!.value"
            class="px-3"
          >
            <template v-for="{ key, scopes, scheme } in requirement" :key="key">
              <AuthScheme v-if="scheme" :scheme="scheme" :scopes="scopes" />
            </template>
          </SelectTab>
        </div>
      </SelectTabs>
    </template>
    <template #parameters>
      <template v-for="{ location, items } in parameters" :key="location">
        <SectionHeader
          :id="`parameters-${location}`"
          :depth="level"
          :title="parameterLabel(location)"
        />
        <AnchorSection :segments="['parameters', location]">
          <div class="rounded-xl border bg-fd-card px-3">
            <SchemaUI
              v-for="{ param, root } in items"
              :key="param.name"
              :client="{ name: param.name, required: param.required }"
              :root="root"
              :read-only="info.method === 'get'"
              :write-only="info.method !== 'get'"
            />
          </div>
        </AnchorSection>
      </template>
    </template>
    <template #body>
      <SelectTabs v-if="info.requestBody" :default-value="bodyItems[0]!.value">
        <SectionHeader id="request-body" :depth="level" :title="t('Request Body')" />
        <div
          v-if="info.requestBody.description"
          class="mb-3 prose-no-margin text-fd-muted-foreground"
        >
          <Markdown :md="info.requestBody.description" />
        </div>
        <SelectTab
          v-for="(content, mediaType) in info.requestBody.content"
          :key="mediaType"
          :anchor-segments="['request-body', mediaType]"
          :value="mediaType"
        >
          <MediaContent :schema="content.schema" :required="info.requestBody.required" request>
            <template #selector>
              <SelectTabTrigger :aria-label="t('Media type')" :items="bodyItems" />
            </template>
          </MediaContent>
        </SelectTab>
      </SelectTabs>
    </template>
    <template #responses>
      <ResponseSection
        v-if="info.responses.length > 0 && ctx.showResponseSchema !== false"
        :responses="info.responses"
        :heading-level="level"
      />
    </template>
    <template #callbacks>
      <template v-if="info.callbacks.length > 0">
        <SectionHeader id="callbacks" :depth="level" :title="t('Callbacks')" />
        <div class="overflow-hidden rounded-xl border bg-fd-card not-prose">
          <Callback
            v-for="(item, i) in info.callbacks"
            :key="i"
            :item="item"
            :path="info.path"
            :heading-level="level + 1"
          />
        </div>
      </template>
    </template>
    <template v-if="info.type === 'operation'" #api-playground>
      <template v-if="playground">
        <component
          :is="ctx.components.Playground"
          v-if="ctx.components.Playground"
          :path="info.path"
          :method="info.method"
          :operation="info.operation"
          :path-item="info.pathItem"
        />
        <PlaygroundClient v-else v-bind="playground" />
      </template>
      <EndpointBar
        v-else
        :method="info.method"
        :route="info.path"
        :deprecated="info.operation.deprecated"
      />
    </template>
    <template v-if="info.type === 'operation'" #api-example>
      <UsageTabs />
    </template>
    <template v-if="info.type === 'webhook'" #requests>
      <RequestTabs />
    </template>
  </component>
</template>
