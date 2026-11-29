<script setup lang="ts">
import { computed, onMounted, shallowRef, watch, type PropType } from "vue";
import { DownloadIcon, FileIcon } from "../../../icons";
import { useTranslations } from "vuesho/ui/translate";
import { iconButtonClassName } from "@vuesho/api-docs/ui/components/playground/panels";
import { ResponseView } from "@vuesho/api-docs/ui/components/playground/result";
import type { FetchResponseResult } from "@vuesho/openapi/playground";
import TextResult from "./TextResult.vue";

const props = defineProps({
  data: { type: Object as PropType<FetchResponseResult>, required: true },
  reset: { type: Function as PropType<() => void>, required: true },
});

/** The language to highlight a text body in, or `null` for a binary body. */
function getTextFormat(mime: string): string | null {
  switch (mime) {
    // https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/MIME_types/Common_types
    case "application/json":
      return "json";
    case "text/html":
      return "html";
    case "text/css":
      return "css";
    case "text/csv":
      return "csv";
    case "application/javascript":
    case "application/x-javascript":
      return "js";
    case "application/xml":
      return "xml";
  }

  if (mime.endsWith("+json")) return "json";
  if (mime.endsWith("+xml")) return "xml";
  if (mime.startsWith("text/")) return "text";
  return null;
}

const t = useTranslations({ note: "playground result display" });
const type = computed(() => props.data.mediaType ?? "text/plain");
const size = computed(() => props.data.body.byteLength);
const lang = computed(() => getTextFormat(type.value));
const headers = computed(() => Array.from(props.data.headers));
const binaryText = computed(() =>
  t("Binary response body, {length} bytes", {
    variables: {
      length: String(size.value),
    },
  }),
);

// Fumadocs gives each element its own object URL from a ref callback, which revokes it. A function ref of Vue has no
// cleanup, so one object URL, made once mounted, serves the link and the image, and the watch revokes it when the body
// changes or the component unmounts.
const bodyUrl = shallowRef<string>();
onMounted(() => {
  watch(
    () => [props.data.body, type.value] as const,
    ([body, mediaType], _, onCleanup) => {
      // No element shows an empty body.
      if (body.byteLength === 0) return;
      const url = URL.createObjectURL(new Blob([body], { type: mediaType }));
      bodyUrl.value = url;
      onCleanup(() => URL.revokeObjectURL(url));
    },
    { immediate: true },
  );
});
</script>

<template>
  <ResponseView
    :status="data.status"
    :duration="data.duration"
    :size="size"
    :url="data.url"
    :headers="headers"
    @clear="reset()"
  >
    <template v-if="size > 0" #actions>
      <a
        :href="bodyUrl"
        :download="data.fileName ?? 'response'"
        :aria-label="t('Download')"
        :title="t('Download')"
        :class="iconButtonClassName"
      >
        <DownloadIcon />
      </a>
    </template>
    <div v-if="type.startsWith('image/')" class="flex min-h-full items-center justify-center p-4">
      <img :src="bodyUrl" alt="" class="max-w-full rounded-lg border" />
    </div>
    <TextResult v-else-if="lang" :lang="lang" :data="data" />
    <div v-else class="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <FileIcon class="size-5 text-fd-muted-foreground" />
      <p class="text-sm font-medium">{{ binaryText }}</p>
      <p v-if="type" class="font-mono text-xs text-fd-muted-foreground">{{ type }}</p>
    </div>
  </ResponseView>
</template>
