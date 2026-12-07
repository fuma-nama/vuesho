<script setup lang="ts">
import { computed, onBeforeUpdate, shallowReactive, shallowRef, useAttrs, watch } from "vue";
import { useAddingSlot } from "vuesho/client";
import type { SortedResult } from "vuesho/search";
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
} from "../../ui/components/dialog/search";
import type { DefaultDialogProps } from "./dialog";

defineOptions({ inheritAttrs: false });
const props = withDefaults(defineProps<DefaultDialogProps>(), { links: () => [] });
const emit = defineEmits<{ "update:open": [open: boolean] }>();

// Attributes aren't reactive, so they are read from an object that takes the new ones before each update.
const attrs = useAttrs();
const values = shallowReactive({ ...props, ...attrs });
onBeforeUpdate(() => Object.assign(values, props, attrs));

const Footer = useAddingSlot("search-footer");
const tags = computed(() => props.tags ?? []);
const tag = shallowRef(props.defaultTag);
watch(
  () => props.defaultTag,
  (value) => {
    tag.value = value;
  },
);

const { search, onSearchChange, isLoading, data, error } = props.search(values, tag);
watch(error, (value) => {
  if (value) console.error(value);
});
const defaultItems = computed<SortedResult[] | null>(() => {
  if (props.links.length === 0) return null;
  return props.links.map(([name, link]) => ({ type: "page", id: name, content: name, url: link }));
});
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
        <TagsList v-if="tags.length > 0" v-model:tag="tag" :allow-clear="allowClear ?? false">
          <TagsListItem v-for="item in tags" :key="item.value" :value="item.value">
            {{ item.name }}
          </TagsListItem>
        </TagsList>
        <Footer v-if="Footer" />
      </SearchDialogFooter>
    </SearchDialogContent>
  </SearchDialog>
</template>
