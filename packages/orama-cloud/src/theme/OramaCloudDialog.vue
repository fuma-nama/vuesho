<script setup lang="ts">
import { OramaCloud } from "@orama/core";
import { computed } from "vue";
import OramaSearchDialog from "../ui/components/dialog/search-orama";
import { useAddingSlot } from "vuesho/client";
import type { SearchPluginDialogProps } from "vuesho/theme";
import type { OramaCloudValues } from "./types";

// Vue casts a missing boolean prop to `false`, so `showOrama` defaults to `undefined`, which leaves the label to the
// default of the dialog of the UI.
const props = withDefaults(defineProps<SearchPluginDialogProps & OramaCloudValues>(), {
  showOrama: undefined,
});
const emit = defineEmits<{ "update:open": [open: boolean] }>();
const Footer = useAddingSlot("search-footer");
const client = computed(() => new OramaCloud({ projectId: props.projectId, apiKey: props.apiKey }));
</script>

<template>
  <OramaSearchDialog
    :open="open"
    :links="links"
    :tags="tags"
    :default-tag="defaultTag"
    :allow-clear="allowClear"
    :show-orama="showOrama"
    :client="client"
    :search-options="{ datasources: [datasource], ...searchOptions }"
    @update:open="emit('update:open', $event)"
  >
    <template v-if="Footer" #footer><Footer /></template>
  </OramaSearchDialog>
</template>
