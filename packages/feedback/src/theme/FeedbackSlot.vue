<script setup lang="ts">
import { computed } from "vue";
import { usePage } from "vuesho/client";
import type { FeedbackPageData } from "../plugin";
// The file rather than its folder, whose text feedback imports `@floating-ui/vue`.
import Feedback from "../ui/components/feedback/client/Feedback.vue";

const page = usePage();
const feedback = computed(() => (page.value.pageData as FeedbackPageData).feedback);
</script>

<template>
  <Feedback v-if="feedback?.page" :key="page.url" :action="feedback.page" />
</template>
