<script setup lang="ts">
import { computed } from "vue";
import { getNamedType, type GraphQLType } from "graphql";
import { linkClassName } from "./classes";

/** A type annotation like `[User!]!`, whose named type links to `href`, where the type is explained. */
const props = defineProps<{ type: GraphQLType; href: string }>();
const parts = computed(() => {
  const { name } = getNamedType(props.type);
  const annotation = String(props.type);
  const start = annotation.indexOf(name);
  return {
    name,
    before: annotation.slice(0, start),
    after: annotation.slice(start + name.length),
  };
});
</script>

<template>
  <code class="font-mono text-fd-muted-foreground"
    >{{ parts.before }}<a :href="href" :class="linkClassName">{{ parts.name }}</a
    >{{ parts.after }}</code
  >
</template>
