<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { definePage, useRouter } from "vuesho/client";
import { StoryFrame } from "@vuesho/story/ui/client/frame";
import LayoutsPreview from "../../../layouts/LayoutsPreview.vue";
import { frameUrl, pages } from "../../../layouts/preview-tree";

definePage({
  data: { title: "Layout preview", noindex: true },
  staticParams: pages.map((item) => ({
    path: item.url.slice(frameUrl.length).split("/").slice(1),
  })),
});

const isPreviewPage = (path: string) => pages.some((item) => item.url === path);
const router = useRouter();
let removeHook: (() => void) | undefined;
onMounted(() => {
  removeHook = router.beforeEach((to) => {
    if (isPreviewPage(to.path)) return;
    window.parent.location.assign(to.href);
    return false;
  });
});
onBeforeUnmount(() => removeHook?.());
</script>

<template>
  <StoryFrame :Component="LayoutsPreview" />
</template>
