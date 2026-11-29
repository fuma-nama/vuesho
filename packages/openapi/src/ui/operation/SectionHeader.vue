<script setup lang="ts">
import { Heading } from "../components/heading";

/** `title` is also a slot of the same name, and the default slot goes after it. */
defineProps<{ id: string; depth: number; title?: string }>();
</script>

<template>
  <div class="flex flex-wrap items-center gap-2 mt-10 mb-3 first:mt-0">
    <Heading :id="id" :depth="depth" class="my-0! me-auto">
      <slot name="title">{{ title }}</slot>
    </Heading>
    <slot />
  </div>
</template>
