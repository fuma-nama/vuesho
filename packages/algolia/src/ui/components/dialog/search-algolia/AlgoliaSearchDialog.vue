<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { useSite } from "vuesho/client";
import type { SortedResult } from "vuesho/search";
import { useAlgoliaSearch } from "../../../search";
import {
  SearchDialog,
  SearchDialogClose,
  SearchDialogContent,
  SearchDialogFooter,
  SearchDialogHeader,
  SearchDialogIcon,
  SearchDialogInput,
  SearchDialogList,
  SearchDialogOverlay,
  TagsList,
  TagsListItem,
} from "vuesho/ui/components/dialog/search";
import type { AlgoliaSearchDialogProps } from "./index";

const props = withDefaults(defineProps<AlgoliaSearchDialogProps>(), {
  tags: () => [],
  showAlgolia: false,
  allowClear: false,
  links: () => [],
});
const emit = defineEmits<{ "update:open": [open: boolean] }>();

const tag = shallowRef(props.defaultTag);
const { lang: locale } = useSite();
const { search, onSearchChange, isLoading, data, error } = useAlgoliaSearch(() => ({
  tag: tag.value,
  locale: locale.value,
  ...props.searchOptions,
}));
const defaultItems = computed<SortedResult[] | null>(() => {
  if (props.links.length === 0) return null;
  return props.links.map(([name, link]) => ({
    type: "page",
    id: name,
    content: name,
    url: link,
  }));
});

watch(
  () => props.defaultTag,
  (v) => {
    tag.value = v;
  },
);
</script>

<template>
  <SearchDialog
    :search="search"
    :is-loading="isLoading"
    :data="data"
    :error="error"
    :open="open"
    @update:search="onSearchChange"
    @update:open="emit('update:open', $event)"
  >
    <SearchDialogOverlay />
    <SearchDialogContent>
      <SearchDialogHeader>
        <SearchDialogIcon />
        <SearchDialogInput />
        <SearchDialogClose />
      </SearchDialogHeader>
      <SearchDialogList :default-items="defaultItems" />
      <SearchDialogFooter>
        <TagsList v-if="tags.length > 0" v-model:tag="tag" :allow-clear="allowClear">
          <TagsListItem v-for="item in tags" :key="item.value" :value="item.value">
            {{ item.name }}
          </TagsListItem>
          <a
            v-if="showAlgolia"
            href="https://algolia.com"
            rel="noreferrer noopener"
            class="ms-auto text-xs text-fd-muted-foreground"
          >
            Search powered by Algolia
          </a>
        </TagsList>
        <a
          v-else-if="showAlgolia"
          href="https://algolia.com"
          rel="noreferrer noopener"
          class="ms-auto text-xs text-fd-muted-foreground"
        >
          Search powered by Algolia
        </a>
        <slot name="footer" />
      </SearchDialogFooter>
    </SearchDialogContent>
  </SearchDialog>
</template>
