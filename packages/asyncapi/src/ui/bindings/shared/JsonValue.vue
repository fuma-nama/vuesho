<script setup lang="ts">
import { computed } from "vue";
import { ClientCodeBlock } from "../../components/codeblock";

/** A value with a nested structure, like an access policy. */
const props = defineProps<{ value: unknown }>();
const code = computed(() => JSON.stringify(props.value, null, 2));
const codeblock = { class: "my-0" };
</script>

<template>
  <ClientCodeBlock lang="json" :code="code" :codeblock="codeblock" />
</template>
