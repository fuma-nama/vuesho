<script setup lang="ts">
// The body of Sanity of a site that replaces the component of the callouts, as the docs show.
import type { SanityBodyProps } from "../../src";
import { SanityBody } from "../../src/theme";
import Callout from "./SanityCallout.vue";

const props = defineProps<SanityBodyProps>();
</script>

<template>
  <SanityBody v-bind="props" :components="{ types: { callout: Callout } }" />
</template>
