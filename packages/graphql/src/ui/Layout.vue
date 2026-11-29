<script setup lang="ts">
import type { PropType, VNodeChild } from "vue";
import type { GraphQLPageItem } from "@vuesho/graphql/client";

defineProps({
  items: { type: Array as PropType<GraphQLPageItem[]>, default: undefined },
});
defineSlots<{ item: (props: { item: GraphQLPageItem }) => VNodeChild }>();
</script>

<template>
  <div class="flex flex-col gap-24 text-sm @container">
    <slot v-for="item in items" name="item" :item="item" />
  </div>
</template>
