<script setup lang="ts">
import type { PropType } from "vue";
import type { ViewPageOf } from "vuesho/client";
import type { BlogViews } from "../types";
import { BlogTagsView } from "../ui/components/layouts";
import { HomeShell } from "vuesho/theme";

defineProps({
  page: {
    type: Object as PropType<ViewPageOf<BlogViews, "blog.tags">>,
    required: true,
  },
});
</script>

<template>
  <HomeShell>
    <BlogTagsView v-bind="page.props" />
  </HomeShell>
</template>
