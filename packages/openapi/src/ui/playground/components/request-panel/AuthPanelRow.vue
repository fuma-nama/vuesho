<script setup lang="ts">
import type { Component, PropType } from "vue";
import { LinkRow } from "@vuesho/api-docs/ui/components/playground/fields";
import type { AuthPanelProps } from "@vuesho/openapi/playground";
import { useAuthField } from "./context";

/** A row that opens `component` in a panel of the auth field. `title` is also a slot of the same name. */
defineProps({
  title: { type: String, default: undefined },
  component: { type: [Object, Function] as PropType<Component<AuthPanelProps>>, required: true },
});
defineSlots<{ title?: () => unknown }>();
const { field, onAuthorize } = useAuthField();
</script>

<template>
  <LinkRow :name="field.schemeId" @click="onAuthorize({ field, component })">
    <slot name="title">{{ title }}</slot>
  </LinkRow>
</template>
