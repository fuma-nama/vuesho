<script setup lang="ts">
import { provide, toRef } from "vue";
import type { Highlighter } from "vuesho/highlight";
import type { CodeBlockProps } from "../codeblock";
import type { Components } from "../../hast";
import { PropsKey, SlotsKey, type CodeBlockSlots } from "./context";
import Highlighted from "./Highlighted.vue";
import Placeholder from "./Placeholder.vue";

const props = withDefaults(
  defineProps<{
    highlighter: Highlighter;
    lang: string;
    code: string;
    codeblock?: CodeBlockProps;
    wrapInSuspense?: boolean;
    components: Partial<Components>;
  }>(),
  { wrapInSuspense: true },
);
/** The slots of the code block that the default `pre` renders. */
const slots = defineSlots<CodeBlockSlots>();
provide(PropsKey, toRef(props, "codeblock"));
provide(SlotsKey, slots);
</script>

<template>
  <Highlighted :highlighter="highlighter" :lang="lang" :code="code" :components="components">
    <!-- only loading suspends -->
    <template v-if="wrapInSuspense && highlighter.loadLanguage" #fallback>
      <Placeholder :code="code" :components="components" />
    </template>
  </Highlighted>
</template>
