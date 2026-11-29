<script setup lang="ts">
import { useOperation } from "@vuesho/openapi/client";
import { EndpointBar } from "../components/endpoint";

/** The endpoint bar of the operation, shown while its playground loads, without the options of the playground. */
defineOptions({ inheritAttrs: false });
const info = useOperation();
</script>

<template>
  <EndpointBar :method="info.method" :route="info.path" :deprecated="info.operation.deprecated" />
</template>
