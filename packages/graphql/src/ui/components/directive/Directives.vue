<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import type { DirectiveNode } from "graphql";
import { cn } from "cn";
import Directive from "./Directive.vue";

/** Applied directives, like `@auth(requires: USER)`. A chip opens the definition of its directive. */
const props = defineProps<{
  directives: readonly DirectiveNode[];
  class?: HTMLAttributes["class"];
}>();
const className = computed(() => cn("not-prose flex flex-wrap gap-1.5", props.class));
</script>

<template>
  <div :class="className">
    <Directive v-for="(directive, i) in directives" :key="i" :node="directive" />
  </div>
</template>
