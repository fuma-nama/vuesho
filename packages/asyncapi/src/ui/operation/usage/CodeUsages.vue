<script lang="ts">
import type { CodeUsageGeneratorRegistry } from "@vuesho/asyncapi/client";

let defaultCodeUsages: CodeUsageGeneratorRegistry | undefined;

const storageKey = "fumadocs-asyncapi-code-usage";
</script>

<script setup lang="ts">
import { computed, h, shallowRef } from "vue";
import { useTranslations } from "vuesho/ui/translate";
import {
  ExampleActions,
  exampleCodeBlock,
  ExampleSelect,
  selectCodeUsage,
  useCodeUsageId,
} from "@vuesho/api-docs/ui/components/example";
import {
  createCodeUsageGeneratorRegistry,
  fillVariables,
  getBindingKey,
  getUrlParts,
  isUrlProtocol,
  registerDefaultCodeUsages,
  resolveServerUrl,
  useOperation,
  useOperationSecurity,
  useRenderContext,
  useServer,
  createOperationRegistry,
  type CodeUsageData,
} from "@vuesho/asyncapi/client";
import { useBindings } from "../../bindings";
import { ClientCodeBlock } from "../../components/codeblock";
import { MessageName } from "../../components/message-name";

// The code samples of the operation for the selected server, with a select of their languages.
const t = useTranslations({ note: "operation page" });
const registry =
  useRenderContext().codeUsages ??
  (defaultCodeUsages ??= registerDefaultCodeUsages(createCodeUsageGeneratorRegistry()));
const operation = useOperation();
const security = useOperationSecurity();
const { servers, server } = useServer();
const messageId = shallowRef<string>();
const selected = useCodeUsageId(storageKey);
const schema = computed(() => (server.value ? servers.value[server.value.id] : undefined));
const key = computed(() => (schema.value ? getBindingKey(schema.value.protocol) : ""));
const message = computed(() => {
  const { messages } = operation.value;
  return messages.find((item) => item.id === messageId.value) ?? messages[0];
});
const serverBindings = useBindings(() => schema.value?.bindings);
const channelBindings = useBindings(() => operation.value.channel.bindings);
const operationBindings = useBindings(() => operation.value.operation.bindings);
const messageBindings = useBindings(() => message.value?.message.bindings);

const usage = computed(() => {
  const selectedServer = server.value;
  if (!selectedServer || !schema.value) return;
  const { action, operation: object, channel, parameters, messages } = operation.value;

  const values: Record<string, string> = {};
  for (const { name, parameter } of parameters) {
    const value = parameter.default ?? parameter.examples?.[0] ?? parameter.enum?.[0];
    if (value !== undefined) values[name] = value;
  }
  const address = fillVariables(channel.address ?? "", values);
  let url: string | undefined;
  if (isUrlProtocol(schema.value.protocol)) {
    const query = new URLSearchParams();
    // One API key in the query for the server, and one for the operation.
    for (const items of [security.value.server, security.value.operation]) {
      const { scheme } = items.find((item) => item.scheme.in === "query") ?? {};
      if (scheme?.name) query.set(scheme.name, "YOUR_API_KEY");
    }
    url = getUrlParts(schema.value, selectedServer.variables, address).join("");
    if (query.size > 0) url += `?${query}`;
  }

  const item = message.value;
  const example = item?.examples[0];
  const data: CodeUsageData = {
    protocol: schema.value.protocol,
    server: resolveServerUrl(schema.value, selectedServer.variables),
    address,
    received: action === "send",
    message: item && {
      name: item.name,
      contentType: item.contentType,
      headers: example?.headers,
      payload: example?.payload,
    },
    bindings: {
      server: serverBindings.value.get(key.value),
      channel: channelBindings.value.get(key.value),
      operation: operationBindings.value.get(key.value),
      message: messageBindings.value.get(key.value),
    },
  };
  const samples: { value: string; label: string; lang: string; code: string }[] = [];
  for (const [id, generator] of createOperationRegistry(registry, object).map()) {
    const code = generator.generate(data, { url });
    if (code)
      samples.push({
        value: id,
        label: generator.label ?? generator.lang,
        lang: generator.lang,
        code,
      });
  }
  if (samples.length === 0) return;

  return {
    samples,
    sample: samples.find((each) => each.value === selected.value) ?? samples[0]!,
    selectMessage: !data.received && messages.length > 1,
  };
});
const messageItems = computed(() =>
  operation.value.messages.map((item) => ({
    value: item.id,
    label: () => h(MessageName, { item }),
    description: item.message.summary,
  })),
);
const codeblock = computed(() => ({
  ...exampleCodeBlock,
  title: usage.value?.selectMessage ? undefined : t("Code Sample"),
}));
</script>

<template>
  <ClientCodeBlock
    v-if="usage"
    :lang="usage.sample.lang"
    :code="usage.sample.code"
    :codeblock="codeblock"
  >
    <template v-if="usage.selectMessage" #title>
      <ExampleSelect
        :items="messageItems"
        :value="message!.id"
        align="start"
        class="-ms-2 max-w-full text-fd-foreground"
        @update:value="(id) => (messageId = id)"
      />
    </template>
    <template #actions="actions">
      <ExampleActions v-bind="actions">
        <ExampleSelect
          :items="usage.samples"
          :value="usage.sample.value"
          @update:value="(value) => selectCodeUsage(storageKey, value)"
        />
      </ExampleActions>
    </template>
  </ClientCodeBlock>
</template>
