<script setup lang="ts">
import type { PropType } from "vue";
import type { CodeBlockProps } from "vuesho/ui/components/codeblock";
import { useComponents } from "@vuesho/asyncapi/client";

/** The code block of the page. Its slots `title` and `actions` go in its title bar. */
defineProps({
  lang: { type: String, required: true },
  code: { type: String, required: true },
  codeblock: { type: Object as PropType<CodeBlockProps>, default: undefined },
});
const { CodeBlock } = useComponents();
</script>

<template>
  <component :is="CodeBlock" :lang="lang" :code="code" :codeblock="codeblock">
    <template v-for="(_, name) in $slots" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps ?? {}" />
    </template>
  </component>
</template>
