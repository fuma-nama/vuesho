<script setup lang="ts">
import { definePage } from "vuesho/client";
import { StoryFrame } from "@vuesho/story/ui/client/frame";
import LayoutsPreview from "../../../layouts/LayoutsPreview.vue";

definePage({
  data: { title: "Layout preview", noindex: true },
});
</script>

<template>
  <StoryFrame :Component="LayoutsPreview" />
</template>
