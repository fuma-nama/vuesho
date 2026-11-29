<script setup lang="ts">
import Fields from "./Fields.vue";
import Row from "./Row.vue";

/** A row of nested fields, like the exchange of a channel, which are the default slot. */
defineProps<{ label: string; title?: string }>();
</script>

<template>
  <Row :label="label">
    <template #value>
      <div class="overflow-hidden rounded-lg border bg-fd-secondary/50">
        <p
          v-if="title"
          class="border-b border-fd-border/60 px-3 py-2 text-xs text-fd-muted-foreground"
        >
          {{ title }}
        </p>
        <Fields><slot /></Fields>
      </div>
    </template>
  </Row>
</template>
