<script setup lang="ts">
import type { NotionBodyProps } from "../../src";
import { NotionBody } from "../../src/theme";
import Callout from "./NotionCallout.vue";

const props = defineProps<NotionBodyProps>();
</script>

<template>
  <NotionBody v-bind="props" :components="{ callout: Callout }" />
</template>
