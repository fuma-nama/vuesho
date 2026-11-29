<script setup lang="ts">
import { Heading } from "../heading";

/** The heading of a section of an operation or a type. `title` is also a slot of the same name. */
defineProps<{ id: string; depth: number; title?: string }>();
</script>

<template>
  <Heading :id="id" :depth="depth" class="mt-10! mb-3! first:mt-0!">
    <slot name="title">{{ title }}</slot>
  </Heading>
</template>
