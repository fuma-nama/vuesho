<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { useDrawerRootContext } from "./context";

/** A container for the drawer contents, which a mouse drag doesn't swipe from. It renders a `<div>` element. */
defineProps</* @vue-ignore */ HTMLAttributes>();
useDrawerRootContext();
</script>

<template>
  <div data-drawer-content="">
    <slot />
  </div>
</template>
