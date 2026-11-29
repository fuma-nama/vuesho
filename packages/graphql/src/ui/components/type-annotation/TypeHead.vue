<script setup lang="ts">
import { computed } from "vue";
import {
  isInputObjectType,
  isInterfaceType,
  isObjectType,
  isUnionType,
  type GraphQLNamedType,
} from "graphql";
import { Badge } from "@vuesho/api-docs/ui/components/badge";
import { getNamedTypeKind } from "@vuesho/graphql/client";
import { getKindColor } from "../badge";
import TypeList from "./TypeList.vue";

/** The head of the SDL of a named type, like `type Customer implements Node`, whose other types link to their pages. */
const props = defineProps<{ type: GraphQLNamedType }>();
const kind = computed(() => getNamedTypeKind(props.type));
</script>

<template>
  <Badge :color="getKindColor(kind)" class="text-xs">{{ kind === "object" ? "type" : kind }}</Badge>
  <code class="min-w-0 wrap-break-word"
    >{{ type.name
    }}<TypeList
      v-if="isObjectType(type) || isInterfaceType(type)"
      keyword="implements"
      separator="&"
      :types="type.getInterfaces()"
    /><TypeList v-if="isUnionType(type)" keyword="=" separator="|" :types="type.getTypes()" /><span
      v-if="isInputObjectType(type) && type.isOneOf"
      class="text-fd-muted-foreground"
      >{{ " @oneOf" }}</span
    ></code
  >
</template>
