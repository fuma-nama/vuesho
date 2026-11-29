<script setup lang="ts">
import { computed, provide, type PropType } from "vue";
import type { AuthField } from "@vuesho/openapi/playground";
import { AuthFieldKey, type AuthTarget } from "./context";
import AuthPanelRow from "./AuthPanelRow.vue";
import AuthValue from "./AuthValue.vue";

/** Renders the rows of an auth field with its provider. */
const props = defineProps({
  field: { type: Object as PropType<AuthField>, required: true },
});
const emit = defineEmits<{ authorize: [target: AuthTarget] }>();
provide(AuthFieldKey, {
  field: computed(() => props.field),
  onAuthorize: (target) => emit("authorize", target),
});
</script>

<template>
  <component :is="field.provider.render!" :field="field" :Value="AuthValue" :Panel="AuthPanelRow" />
</template>
