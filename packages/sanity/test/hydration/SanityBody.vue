<script setup lang="ts">
import type { SanityBodyProps } from "../../src";
import { SanityBody } from "../../src/theme";
import Callout from "./SanityCallout.vue";

const props = defineProps<SanityBodyProps>();
</script>

<template>
  <SanityBody v-bind="props" :components="{ types: { callout: Callout } }" />
</template>
