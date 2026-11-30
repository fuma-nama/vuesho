<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import { definePage, useRouter } from "vuesho/client";
import { StoryFrame } from "@vuesho/story/ui/client/frame";
import LayoutsPreview from "../../../layouts/LayoutsPreview.vue";
import { frameUrl, pages } from "../../../layouts/preview-tree";

definePage({
  data: { title: "Layout preview", noindex: true },
  // Every page of the preview's tree is a path of this page.
  staticParams: pages.map((item) => ({
    path: item.url.slice(frameUrl.length).split("/").slice(1),
  })),
});

// A page of the site outside the preview, like a result of the search, opens in the page that embeds the frame, so the
// frame keeps the story that its variant picker controls.
const router = useRouter();
let removeHook: (() => void) | undefined;
onMounted(() => {
  removeHook = router.beforeEach((to) => {
    if (pages.some((item) => item.url === to.path)) return;
    window.parent.location.assign(to.href);
    return false;
  });
});
onBeforeUnmount(() => removeHook?.());
</script>

<template>
  <StoryFrame :Component="LayoutsPreview" />
</template>
