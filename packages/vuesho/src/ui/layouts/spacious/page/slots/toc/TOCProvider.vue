<script setup lang="ts">
import * as Base from "../../../../../components/toc";
import type { TOCProviderProps } from "./index";

// Vue casts an absent boolean prop to `false`, so a default of `undefined` keeps it absent.
const props = withDefaults(defineProps<TOCProviderProps>(), { single: undefined });
</script>

<template>
  <Base.TOCProvider v-bind="props">
    <slot />
  </Base.TOCProvider>
</template>
