<script setup lang="ts">
import { useId, type HTMLAttributes } from "vue";
import { useDrawerRootContext } from "./context";

/** Moves the drawer to the end of `<body>` while it is mounted. It renders a `<div>` element. */
defineOptions({ inheritAttrs: false });
defineProps</* @vue-ignore */ HTMLAttributes>();

const { mounted } = useDrawerRootContext();
const id = useId();
</script>

<template>
  <Teleport v-if="mounted" to="body">
    <div :id="id" data-base-ui-portal="" v-bind="$attrs">
      <slot />
    </div>
  </Teleport>
</template>
