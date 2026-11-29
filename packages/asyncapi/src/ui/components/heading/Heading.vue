<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { useAnchorId } from "@vuesho/api-docs/ui/auto-anchor";
import { useComponents } from "@vuesho/asyncapi/client";

/**
 * A heading of the page, whose `id` is resolved against the anchor sections it is under.
 */
const props = defineProps<{ id: string; depth: number } & /* @vue-ignore */ HTMLAttributes>();
const { Heading: Comp } = useComponents();
const anchorId = useAnchorId(() => [props.id]);
</script>

<template>
  <component :is="Comp" :id="anchorId" :depth="depth"><slot /></component>
</template>
