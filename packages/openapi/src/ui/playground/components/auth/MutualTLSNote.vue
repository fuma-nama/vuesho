<script setup lang="ts">
import type { PropType } from "vue";
import { ShieldCheck } from "../../../icons";
import { useTranslations } from "vuesho/ui/translate";
import type { AuthField, AuthRenderProps } from "@vuesho/openapi/playground";
import { Markdown } from "../../../components/markdown";

defineProps({
  field: { type: Object as PropType<AuthField>, required: true },
  Value: { type: [Object, Function] as PropType<AuthRenderProps["Value"]>, required: true },
  Panel: { type: [Object, Function] as PropType<AuthRenderProps["Panel"]>, required: true },
});
const t = useTranslations({ note: "playground" });
</script>

<template>
  <div class="flex gap-2 border-b px-4 py-2.5 text-xs text-fd-muted-foreground last:border-b-0">
    <ShieldCheck class="mt-px size-3.5 shrink-0" />
    <div class="min-w-0 flex-1 [&_a]:underline">
      <p>{{ t("Requires a client certificate installed in your browser.") }}</p>
      <Markdown v-if="field.scheme.description" :md="field.scheme.description" />
    </div>
  </div>
</template>
