<script setup lang="ts">
import type { PropType } from "vue";
import type { ViewPageOf } from "vuesho/client";
import type { ChangelogViews } from "../types";
import { ChangelogIndexView } from "../ui/components/layouts";
import { HomeShell } from "vuesho/theme";

defineProps({
  page: {
    type: Object as PropType<ViewPageOf<ChangelogViews, "changelog.index">>,
    required: true,
  },
});
</script>

<template>
  <HomeShell>
    <ChangelogIndexView :entries="page.props.entries">
      <template #body="{ entry }">
        <component :is="page.contentOf[entry.id]" v-if="page.contentOf[entry.id]" />
      </template>
    </ChangelogIndexView>
  </HomeShell>
</template>
