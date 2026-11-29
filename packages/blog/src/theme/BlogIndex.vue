<script setup lang="ts">
import type { PropType } from "vue";
import type { ViewPageOf } from "vuesho/client";
import type { BlogViews } from "../types";
import { BlogIndexView } from "../ui/components/layouts";
import { HomeShell } from "vuesho/theme";

defineProps({
  page: {
    type: Object as PropType<ViewPageOf<BlogViews, "blog.index">>,
    required: true,
  },
});
</script>

<template>
  <HomeShell>
    <BlogIndexView v-bind="page.props" />
  </HomeShell>
</template>
