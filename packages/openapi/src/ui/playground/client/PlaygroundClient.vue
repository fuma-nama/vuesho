<script setup lang="ts">
import { computed, shallowRef, watch, type PropType } from "vue";
import { DialogRoot } from "reka-ui";
import { StfProvider } from "@vuesho/stf";
import { DialogPopup, PlaygroundTrigger } from "@vuesho/api-docs/ui/components/dialog";
import { SchemaProvider } from "@vuesho/api-docs/ui/components/playground/schema";
import { useOpenAPI, useOperation } from "@vuesho/openapi/client";
import { usePlayground, type PlaygroundClientOptions } from "@vuesho/openapi/playground";
import { EndpointBar } from "../../components/endpoint";
import { Markdown } from "../../components/markdown";
import { builtinAuthProviders } from "../components/auth";
import PlaygroundDialog from "./PlaygroundDialog.vue";

/** The endpoint of the operation, which opens the playground in a dialog. Its attributes go to the endpoint bar. */
defineOptions({ inheritAttrs: false });
const props = defineProps({
  authProviders: {
    type: Array as PropType<PlaygroundClientOptions["authProviders"]>,
    default: undefined,
  },
  transformAuthInputs: {
    type: Function as PropType<PlaygroundClientOptions["transformAuthInputs"]>,
    default: undefined,
  },
  fetchOptions: {
    type: Object as PropType<PlaygroundClientOptions["fetchOptions"]>,
    default: undefined,
  },
  components: {
    type: Object as PropType<PlaygroundClientOptions["components"]>,
    default: undefined,
  },
  renderParameterField: {
    type: Function as PropType<PlaygroundClientOptions["renderParameterField"]>,
    default: undefined,
  },
  renderBodyField: {
    type: Function as PropType<PlaygroundClientOptions["renderBodyField"]>,
    default: undefined,
  },
});
const runtime = useOpenAPI();
const info = useOperation();
const providers = computed(() => [...(props.authProviders ?? []), ...builtinAuthProviders]);
const playground = usePlayground(() => ({
  authProviders: providers.value,
  transformAuthInputs: props.transformAuthInputs,
  fetchOptions: props.fetchOptions,
}));
// A page rendered in the browser reads the returned flow on its first render.
const open = shallowRef(playground.auth.flowReturned.value);

watch(playground.auth.flowReturned, (returned) => {
  if (returned) open.value = true;
});
</script>

<template>
  <StfProvider :value="playground.stf.value">
    <SchemaProvider
      :doc-root="runtime.doc.dereferenced as never"
      write-only
      :read-only="false"
      :Markdown="Markdown"
    >
      <DialogRoot v-model:open="open">
        <EndpointBar
          :method="info.method"
          :route="info.path"
          :deprecated="info.operation.deprecated"
          v-bind="$attrs"
        >
          <PlaygroundTrigger />
        </EndpointBar>
        <DialogPopup class="sm:h-[min(52rem,calc(100dvh-3rem))] sm:w-[min(80rem,calc(100vw-3rem))]">
          <PlaygroundDialog
            :playground="playground"
            :render-parameter-field="renderParameterField"
            :render-body-field="renderBodyField"
            :ResultDisplay="components?.ResultDisplay"
          />
        </DialogPopup>
      </DialogRoot>
    </SchemaProvider>
  </StfProvider>
</template>
