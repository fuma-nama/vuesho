<script setup lang="ts">
import { inject } from "vue";
import { defaultContext, SearchKey } from "./context";

/** Shows the default slot only when search is enabled in the search context. */
const search = inject(SearchKey, defaultContext);
</script>

<template>
  <slot v-if="search.enabled" />
</template>
