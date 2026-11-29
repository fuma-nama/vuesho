<script setup lang="ts">
import { Link } from "vuesho/client";
import { useTypeLink } from "@vuesho/graphql/client";
import { linkClassName } from "./classes";

/** A named type, linked to its page, or plain text without one. */
const props = defineProps<{ name: string }>();
const href = useTypeLink(() => props.name);
</script>

<template>
  <Link v-if="href" :href="href" :class="linkClassName">{{ name }}</Link>
  <template v-else>{{ name }}</template>
</template>
