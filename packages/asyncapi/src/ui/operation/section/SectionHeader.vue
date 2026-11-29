<script setup lang="ts">
import { Heading } from "../../components/heading";

/** `title` is also a slot of the same name, and the default slot goes at the end. */
defineProps<{ id: string; depth: number; title?: string }>();
</script>

<template>
  <div class="mt-10 mb-3 flex flex-wrap items-center gap-2 first:mt-0">
    <Heading :id="id" :depth="depth" class="my-0!">
      <slot name="title">{{ title }}</slot>
    </Heading>
    <div class="ms-auto flex min-w-0 items-center"><slot /></div>
  </div>
</template>
