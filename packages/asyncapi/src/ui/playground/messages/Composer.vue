<script lang="ts">
import type { OperationMessage } from "@vuesho/asyncapi/client";

function getExampleText(message: OperationMessage | undefined): string {
  const payload = message?.examples[0]?.payload;
  if (payload === undefined) return "";
  return typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
}

const customMessage = "";

/**
 * The value of a message in the select. Reka UI refuses an item with an empty value, which is the custom message, so the
 * values of the select are the IDs with a prefix.
 */
const optionOf = (id: string) => `#${id}`;

type Encoding = "text" | "hex" | "base64";
</script>

<script setup lang="ts">
import { computed, h, shallowRef } from "vue";
import { SendHorizontal } from "../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { matches, type JsonSchema } from "@vuesho/api-docs/json-schema";
import { SendShortcut } from "@vuesho/api-docs/ui/components/playground/panels";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@vuesho/api-docs/ui/components/select";
import { RenderNode } from "vuesho/ui/layouts/shared";
import { useChannelMessages } from "@vuesho/asyncapi/client";
import type { Playground } from "@vuesho/asyncapi/playground";
import { MessageName } from "../../components/message-name";
import { parseBinary } from "./binary";

/** Composes a message to send, from the example of a documented message, and hides while disconnected. */
const props = defineProps<{ open: boolean; send: Playground["send"]["value"] }>();
const t = useTranslations({ note: "playground" });
const channelMessages = useChannelMessages();
const outgoing = computed(() => channelMessages.value.outgoing);
const selected = shallowRef(outgoing.value[0]?.id ?? customMessage);
const message = computed(() => outgoing.value.find((item) => item.id === selected.value));
const text = shallowRef(getExampleText(message.value));
const encoding = shallowRef<Encoding>("text");
const check = computed((): { ok: boolean; text: string; data?: ArrayBuffer } | undefined => {
  const payload = message.value?.payload;
  if (text.value && encoding.value !== "text") {
    const data = parseBinary(text.value, encoding.value);
    return data
      ? {
          ok: true,
          data,
          text: t("{length} bytes", { variables: { length: String(data.byteLength) } }),
        }
      : { ok: false, text: encoding.value === "hex" ? t("Invalid hex") : t("Invalid Base64") };
  }
  if (text.value && payload && payload.schemaFormat === undefined) {
    try {
      return matches(payload.schema as JsonSchema, JSON.parse(text.value))
        ? { ok: true, text: t("Matches the schema") }
        : { ok: false, text: t("Doesn't match the schema") };
    } catch {
      return { ok: false, text: t("Invalid JSON") };
    }
  }
});
const data = computed(() => (encoding.value === "text" ? text.value : check.value?.data));
const items = computed(() => [
  { value: optionOf(customMessage), label: t("Custom") },
  ...outgoing.value.map((item) => ({
    value: optionOf(item.id),
    label: () => h(MessageName, { item }),
  })),
]);
const encodings = computed((): { value: Encoding; label: string }[] => [
  { value: "text", label: t("Text") },
  { value: "hex", label: t("Hex") },
  { value: "base64", label: "Base64" },
]);
const checkClassName = computed(() =>
  cn(
    "min-w-0 flex-1 truncate text-xs",
    !props.send || !check.value
      ? "text-fd-muted-foreground"
      : check.value.ok
        ? "text-green-600 dark:text-green-400"
        : "text-amber-600 dark:text-amber-400",
  ),
);
const sendClassName = cn(
  buttonVariants({ variant: "primary", size: "sm" }),
  "shrink-0 gap-1.5 rounded-lg transition-[background-color,scale] active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none",
);

function onSend() {
  // Only a text message that matches its schema is labelled in the log.
  if (props.send && data.value)
    props.send(
      data.value,
      encoding.value === "text" && check.value?.ok ? message.value : undefined,
    );
}

function selectMessage(value: unknown) {
  if (value === null) return;
  const id = (value as string).slice(1);
  selected.value = id;
  text.value = getExampleText(outgoing.value.find((item) => item.id === id));
  encoding.value = "text";
}

function onKeyDown(e: KeyboardEvent) {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    onSend();
  }
}
</script>

<template>
  <div :hidden="!open" class="shrink-0 border-t">
    <div v-if="outgoing.length > 0" class="flex h-10 items-center border-b px-1.5">
      <Select :items="items" :value="optionOf(selected)" @update:value="selectMessage">
        <SelectTrigger
          :aria-label="t('Message type')"
          class="h-7 w-auto max-w-full min-w-0 gap-1.5 border-0 bg-transparent px-2.5 text-xs hover:bg-fd-accent focus:ring-0 focus-visible:ring-2 data-[state=open]:bg-fd-accent"
        >
          <span class="shrink-0 text-fd-muted-foreground">{{ t("Message type") }}</span>
          <SelectValue class="truncate font-medium" />
        </SelectTrigger>
        <SelectContent
          align="start"
          class="max-h-(--reka-select-content-available-height) overflow-y-auto"
        >
          <SelectItem v-for="item in items" :key="item.value" :value="item.value" class="text-xs">
            <RenderNode :node="item.label" />
          </SelectItem>
        </SelectContent>
      </Select>
    </div>
    <textarea
      v-model="text"
      :aria-label="t('Message')"
      :spellcheck="false"
      :placeholder="t('Write a message to send')"
      class="block max-h-60 min-h-24 w-full resize-none bg-transparent px-4 pt-3 pb-1 font-mono text-[0.8125rem] leading-relaxed outline-hidden field-sizing-content placeholder:text-fd-muted-foreground"
      @keydown="onKeyDown"
    />
    <div class="flex items-center gap-2 p-2 ps-4">
      <p :class="checkClassName">
        {{ send ? check?.text : t("This connection only receives messages.") }}
      </p>
      <Select
        :items="encodings"
        :value="encoding"
        @update:value="(v) => v !== null && (encoding = v as Encoding)"
      >
        <SelectTrigger
          :aria-label="t('Encoding')"
          class="h-7 w-auto shrink-0 gap-1.5 border-0 bg-transparent px-2.5 text-xs hover:bg-fd-accent focus:ring-0 focus-visible:ring-2 data-[state=open]:bg-fd-accent"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          <SelectItem
            v-for="item in encodings"
            :key="item.value"
            :value="item.value"
            class="text-xs"
            >{{ item.label }}</SelectItem
          >
        </SelectContent>
      </Select>
      <button type="button" :disabled="!send || !data" :class="sendClassName" @click="onSend">
        <SendHorizontal class="size-3.5" />
        {{ t("Send") }}
        <SendShortcut />
      </button>
    </div>
  </div>
</template>
