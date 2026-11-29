<script setup lang="ts">
import { NotionRichText } from "../../src/ui";

defineProps(["block"]);
</script>

<template>
  <aside class="own-callout">
    <NotionRichText :value="block.callout.rich_text" />
    <slot />
  </aside>
</template>
