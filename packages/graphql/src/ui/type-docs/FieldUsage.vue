<script setup lang="ts">
import { computed, type PropType } from "vue";
import { isInputObjectType, isInterfaceType, isObjectType } from "graphql";
import { useGraphQL, type FieldRef } from "@vuesho/graphql/client";
import { TypeLink } from "../components/type-annotation";

const props = defineProps({
  item: { type: Object as PropType<FieldRef>, required: true },
});
const graphql = useGraphQL();
const className = computed(() => {
  const parent = graphql.value.schema.getType(props.item.parent);
  const field =
    isObjectType(parent) || isInterfaceType(parent) || isInputObjectType(parent)
      ? parent.getFields()[props.item.field]
      : undefined;
  return field?.deprecationReason != null ? "line-through" : undefined;
});
</script>

<template>
  <code :class="className"><TypeLink :name="item.parent" />.{{ item.field }}</code>
</template>
