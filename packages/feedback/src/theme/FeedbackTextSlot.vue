<script setup lang="ts">
import { computed } from "vue";
import { usePage } from "vuesho/client";
import type { FeedbackPageData } from "../plugin";
import { FeedbackText } from "../ui/components/feedback/client";

const page = usePage();
const action = computed(() => (page.value.pageData as FeedbackPageData).feedback?.text);
</script>

<template>
  <FeedbackText v-if="action" :action="action"><slot /></FeedbackText>
  <slot v-else />
</template>
