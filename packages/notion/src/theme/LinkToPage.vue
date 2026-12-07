<script setup lang="ts">
import { computed, type PropType } from "vue";
import type { NotionBlockOfType } from "@vuesho/notion/internal";
import { NotionLinkCard, NotionPageLink } from "../ui/components/link-card";
import { useSitePage } from "./context";

/** A link to a page of the source leads to its page of the site, with its title, and any other one to Notion. */
const props = defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"link_to_page">>, required: true },
});
const findPage = useSitePage();
const linked = computed(() => {
  const value = props.block.link_to_page;
  if (value.type === "database_id") {
    return { id: value.database_id, type: "database" as const, page: undefined };
  }
  if (value.type === "page_id") {
    return { id: value.page_id, type: "page" as const, page: findPage(value.page_id) };
  }

  return { id: value.comment_id, type: "page" as const, page: undefined };
});
</script>

<template>
  <NotionLinkCard
    v-if="linked.page"
    kind="page"
    :label="linked.page.title"
    :url="linked.page.url"
  />
  <NotionPageLink v-else :id="linked.id" label="Open in Notion" :type="linked.type" />
</template>
