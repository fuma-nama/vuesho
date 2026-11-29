<script setup lang="ts">
import { StoryProvider, type WithControlProps } from "../../provider";
import Content from "./Content.vue";

const props = defineProps<WithControlProps>();
</script>

<template>
  <StoryProvider v-bind="props"><Content /></StoryProvider>
</template>
