<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { CollapsibleContent } from "vuesho/ui/components/ui/collapsible";

defineProps</* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <CollapsibleContent data-toc-popover-content="">
    <div class="flex flex-col px-2 max-h-[50vh]"><slot /></div>
  </CollapsibleContent>
</template>
