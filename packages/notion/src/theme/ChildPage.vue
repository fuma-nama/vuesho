<script setup lang="ts">
import type { PropType } from "vue";
import type { NotionBlockOfType } from "@vuesho/notion/internal";
import { NotionLinkCard, NotionPageLink } from "../ui/components/link-card";
import { useSitePage } from "./context";

/** A child page that is in the source leads to its page of the site, with its title, and any other one to Notion. */
defineProps({
  block: { type: Object as PropType<NotionBlockOfType<"child_page">>, required: true },
});
const findPage = useSitePage();
</script>

<template>
  <section data-notion-block="child-page">
    <NotionLinkCard
      v-if="findPage(block.id)"
      kind="page"
      :label="findPage(block.id)!.title"
      :url="findPage(block.id)!.url"
    />
    <NotionPageLink v-else :id="block.id" :label="block.child_page.title" type="page" />
    <div v-if="$slots.default" class="ms-5" data-notion-children="">
      <slot />
    </div>
  </section>
</template>
