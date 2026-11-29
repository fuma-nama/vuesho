<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { CollapsibleContent } from "../../ui/collapsible";

defineProps</* @vue-ignore */ HTMLAttributes>();
</script>

<template>
  <CollapsibleContent>
    <slot />
  </CollapsibleContent>
</template>
