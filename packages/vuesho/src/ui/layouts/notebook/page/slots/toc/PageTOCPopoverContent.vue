<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { CollapsibleContent } from "../../../../../components/ui/collapsible";

defineProps</* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <CollapsibleContent data-toc-popover-content="">
    <div class="flex flex-col px-4 max-h-[50vh] md:px-6"><slot /></div>
  </CollapsibleContent>
</template>
