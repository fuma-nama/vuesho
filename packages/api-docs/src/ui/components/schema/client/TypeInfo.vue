<script setup lang="ts">
import { computed } from "vue";
import { useSchemaUI } from "@vuesho/api-docs/json-schema";
import { cn } from "cn";
import { typeClassName, useTypeContext } from "./context";

const props = defineProps<{
  name: string;
  /** The ID of the schema. */
  type: string;
}>();
const { refs } = useSchemaUI();
const { open, isExpanded } = useTypeContext();
const schema = computed(() => refs.value[props.type]!);
const listClassName = cn(typeClassName, "flex flex-wrap items-center gap-1.5");
const arrayClassName = cn(typeClassName, "flex flex-wrap items-center");
const buttonClassName = cn(
  typeClassName,
  "text-start underline decoration-dotted underline-offset-4 transition-colors hover:text-fd-accent-foreground aria-expanded:text-fd-accent-foreground aria-expanded:decoration-solid",
);
</script>

<template>
  <span
    v-if="schema.type === 'primitive' && !schema.description && !schema.infoTags?.length"
    :class="typeClassName"
    :data-type="schema.primitive"
  >
    <slot />
  </span>
  <span
    v-else-if="schema.type === 'and' || schema.type === 'or'"
    :class="listClassName"
    :data-type="schema.type"
  >
    <template v-for="(item, i) in schema.items" :key="item.$type">
      <template v-if="i > 0">{{ schema.type === "and" ? "&" : "|" }}</template>
      <TypeInfo :name="name" :type="item.$type">{{ item.name }}</TypeInfo>
    </template>
  </span>
  <span v-else-if="schema.type === 'array'" :class="arrayClassName" data-type="array">
    {{ "array<" }}
    <TypeInfo :name="`${name}[]`" :type="schema.item.$type">
      {{ refs[schema.item.$type]!.aliasName }}
    </TypeInfo>
    {{ ">" }}
  </span>
  <button
    v-else
    type="button"
    :aria-expanded="isExpanded?.(name, type)"
    :data-type="schema.type === 'primitive' ? schema.primitive : schema.type"
    :class="buttonClassName"
    @click="open(name, type)"
  >
    <slot />
  </button>
</template>
