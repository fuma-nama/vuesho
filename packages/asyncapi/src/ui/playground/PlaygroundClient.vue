<script setup lang="ts">
import { usePlaygroundTransport } from "@vuesho/asyncapi/playground";
import { ConnectionBar } from "../operation/connection";
import PlaygroundSession from "./PlaygroundSession.vue";

/**
 * The connection bar with a playground for the channel, or the bar alone when no transport connects to the server.
 */
const transport = usePlaygroundTransport();
</script>

<template>
  <ConnectionBar v-if="!transport" />
  <PlaygroundSession v-else />
</template>
