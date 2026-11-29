<script setup lang="ts">
import { computed, type PropType } from "vue";
import { Link } from "vuesho/client";
import { useGraphQL, useOperationLink, type OperationRef } from "@vuesho/graphql/client";
import { KindLabel } from "../components/badge";
import { linkClassName } from "../components/type-annotation";

const props = defineProps({
  item: { type: Object as PropType<OperationRef>, required: true },
});
const graphql = useGraphQL();
const href = useOperationLink(
  () => props.item.kind,
  () => props.item.name,
);
const className = computed(() =>
  graphql.value.schema.getRootType(props.item.kind)?.getFields()[props.item.name]
    ?.deprecationReason != null
    ? "line-through"
    : undefined,
);
</script>

<template>
  <span class="inline-flex items-baseline gap-1.5">
    <KindLabel :kind="item.kind" class="text-xs" />
    <code :class="className">
      <Link v-if="href" :href="href" :class="linkClassName">{{ item.name }}</Link>
      <template v-else>{{ item.name }}</template>
    </code>
  </span>
</template>
