<script setup lang="ts">
import { JsonValue } from "../../shared";

defineProps<{ binding: Record<string, unknown> }>();
</script>

<template>
  <dl class="not-prose py-2">
    <dd>
      <JsonValue :value="binding" />
    </dd>
  </dl>
</template>
