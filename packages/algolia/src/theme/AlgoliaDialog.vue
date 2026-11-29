<script setup lang="ts">
import { liteClient } from "algoliasearch/lite";
import { computed } from "vue";
import AlgoliaSearchDialog from "../ui/components/dialog/search-algolia";
import { useAddingSlot } from "vuesho/client";
import type { SearchPluginDialogProps } from "vuesho/theme";
import type { AlgoliaValues } from "./types";

const props = defineProps<SearchPluginDialogProps & AlgoliaValues>();
const emit = defineEmits<{ "update:open": [open: boolean] }>();
const Footer = useAddingSlot("search-footer");
const client = computed(() => liteClient(props.appId, props.apiKey));
</script>

<template>
  <AlgoliaSearchDialog
    :open="open"
    :links="links"
    :tags="tags"
    :default-tag="defaultTag"
    :allow-clear="allowClear"
    :show-algolia="showAlgolia"
    :search-options="{ client, indexName }"
    @update:open="emit('update:open', $event)"
  >
    <template v-if="Footer" #footer><Footer /></template>
  </AlgoliaSearchDialog>
</template>
