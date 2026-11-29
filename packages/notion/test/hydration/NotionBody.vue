<script setup lang="ts">
// The body of Notion of a site that replaces the component of the callouts, as the docs show.
import type { NotionBodyProps } from "../../src";
import { NotionBody } from "../../src/theme";
import Callout from "./NotionCallout.vue";

const props = defineProps<NotionBodyProps>();
</script>

<template>
  <NotionBody v-bind="props" :components="{ callout: Callout }" />
</template>
