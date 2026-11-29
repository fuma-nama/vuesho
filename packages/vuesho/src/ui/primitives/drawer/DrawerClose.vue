<script setup lang="ts">
import type { ButtonHTMLAttributes } from "vue";
import { useDrawerRootContext } from "./context";

/** A button that closes the drawer. It renders a `<button>` element. */
defineProps</* @vue-ignore */ ButtonHTMLAttributes>();
const { open, setOpen } = useDrawerRootContext();

function onClick() {
  if (open.value) setOpen(false);
}
</script>

<template>
  <button type="button" @click="onClick">
    <slot />
  </button>
</template>
