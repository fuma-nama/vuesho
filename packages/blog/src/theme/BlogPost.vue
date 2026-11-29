<script setup lang="ts">
import { computed, type PropType } from "vue";
import { useWrappingSlot, type ContentPage } from "vuesho/client";
import { toTocItems } from "vuesho/theme";
import type { BlogPostViewProps } from "../types";
import { BlogPostView } from "../ui/components/layouts";
import { HomeShell } from "vuesho/theme";

const props = defineProps({ page: { type: Object as PropType<ContentPage>, required: true } });
const PageContent = useWrappingSlot("page-content");
const toc = computed(() => toTocItems(props.page.toc));
const blog = computed(() => {
  const own = (props.page.pageData as { blog?: BlogPostViewProps }).blog;
  if (!own) {
    throw new Error(
      `The page "${props.page.url}" has the layout \`blog.post\`, which renders the posts of \`blogPlugin()\`: give it another \`layout\`, or list its source in \`source\` of \`blogPlugin()\`.`,
    );
  }
  return own;
});
</script>

<template>
  <HomeShell>
    <BlogPostView v-bind="blog" :toc="toc">
      <PageContent>
        <component :is="page.Content" />
      </PageContent>
    </BlogPostView>
  </HomeShell>
</template>
