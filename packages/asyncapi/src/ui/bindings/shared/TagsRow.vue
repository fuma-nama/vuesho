<script setup lang="ts">
import { computed } from "vue";
import Row from "./Row.vue";

const props = defineProps<{ label: string; value?: Record<string, string> }>();
const entries = computed(() => Object.entries(props.value ?? {}));
</script>

<template>
  <Row v-if="entries.length > 0" :label="label">
    <template #value>
      <div class="flex flex-wrap gap-1.5">
        <span
          v-for="[key, item] in entries"
          :key="key"
          class="inline-flex items-center gap-1 rounded-md border bg-fd-secondary px-2 py-0.5 text-xs"
        >
          <span class="text-fd-muted-foreground">{{ key }}</span>
          <code>{{ item }}</code>
        </span>
      </div>
    </template>
  </Row>
</template>
