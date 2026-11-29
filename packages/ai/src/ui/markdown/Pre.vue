<script setup lang="ts">
import { DynamicCodeBlock } from "vuesho/ui/components/dynamic-codeblock";

defineProps<{ lang: string; code: string }>();
</script>

<template>
  <DynamicCodeBlock :lang="lang === 'mdx' ? 'md' : lang" :code="code.trimEnd()" />
</template>
