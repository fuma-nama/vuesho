<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import type { SortedResult } from "vuesho/search";
import { useFetchSearch } from "../../../search";
import { useI18n } from "../../../contexts/i18n";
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
} from "../search";
import type { DefaultSearchDialogProps } from "./index";

const props = withDefaults(defineProps<DefaultSearchDialogProps>(), {
  tags: () => [],
  allowClear: false,
  links: () => [],
});
const emit = defineEmits<{ "update:open": [open: boolean] }>();

const { locale } = useI18n();
const tag = shallowRef(props.defaultTag);
const { search, onSearchChange, isLoading, data, error } = useFetchSearch(() => ({
  api: props.api,
  locale: locale.value,
  tag: tag.value,
  delayMs: props.delayMs,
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
        </TagsList>
        <slot name="footer" />
      </SearchDialogFooter>
    </SearchDialogContent>
  </SearchDialog>
</template>
