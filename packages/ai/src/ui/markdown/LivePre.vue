<script setup lang="ts">
import { CodeBlock, Pre } from "vuesho/ui/components/codeblock";

defineProps<{ lang: string; code: string }>();
</script>

<template>
  <CodeBlock class="my-0">
    <Pre><code>{{ code.trimEnd() }}</code></Pre>
  </CodeBlock>
</template>
