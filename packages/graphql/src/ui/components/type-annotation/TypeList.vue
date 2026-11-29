<script setup lang="ts">
import type { GraphQLNamedType } from "graphql";
import TypeLink from "./TypeLink.vue";

defineProps<{ keyword: string; separator: string; types: readonly GraphQLNamedType[] }>();
</script>

<template>
  <span v-if="types.length > 0" class="text-fd-muted-foreground"
    >{{ ` ${keyword} `
    }}<template v-for="(item, i) in types" :key="item.name"
      ><template v-if="i > 0">{{ ` ${separator} ` }}</template><TypeLink :name="item.name"
    /></template>
  </span>
</template>
