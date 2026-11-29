<script setup lang="ts">
import { onMounted, watch, type PropType } from "vue";
import { useColorMode } from "vuesho/client";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import type { HttpMethods, OperationObject, PathItemObject } from "@vuesho/openapi";
import { useOpenAPI } from "@vuesho/openapi/client";
import { MethodLabel } from "../../components/method-label";
import { useApiClient } from "@vuesho/openapi/scalar";
import "@scalar/api-client/style.css";

// The props of a component of `Playground`. The card shows the path and the method, as in the source.
const props = defineProps({
  path: { type: String, required: true },
  method: { type: String as PropType<HttpMethods>, required: true },
  operation: { type: Object as PropType<OperationObject>, required: true },
  pathItem: { type: Object as PropType<PathItemObject>, required: true },
});
const { isDark } = useColorMode();
const openapi = useOpenAPI();
const t = useTranslations({ note: "scalar API client" });
const client = useApiClient(openapi.value.doc.bundled);

onMounted(() => {
  // `isDark` is set once the app is mounted, after this component.
  watch(
    isDark,
    (dark, _, onCleanup) => {
      if (dark === undefined) return;
      // Scalar themes by a `light-mode` or `dark-mode` class above its modal, which it mounts on `<body>`.
      const className = dark ? "dark-mode" : "light-mode";
      document.body.classList.add(className);
      onCleanup(() => document.body.classList.remove(className));
    },
    { immediate: true },
  );
});
const buttonClass = cn(buttonVariants({ variant: "default", size: "sm" }), "px-3 py-1.5");
</script>

<template>
  <div
    class="flex flex-row items-center gap-2.5 p-3 rounded-xl border bg-fd-card text-fd-card-foreground not-prose"
  >
    <MethodLabel class="text-xs" :method="method" />
    <code class="flex-1 overflow-auto text-nowrap text-[0.8125rem] text-fd-muted-foreground">
      {{ path }}
    </code>
    <button
      type="submit"
      :class="buttonClass"
      @click="client.open({ path: props.path, method: props.method })"
    >
      {{ t("Test") }}
    </button>
  </div>
</template>
