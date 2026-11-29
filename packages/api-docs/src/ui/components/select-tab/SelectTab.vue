<script setup lang="ts">
import type { HTMLAttributes } from "vue";
import { AnchorSection, useAnchorLink } from "../../auto-anchor";
import { useSelectTabsContext } from "./context";

defineOptions({ inheritAttrs: false });

const props = defineProps<
  {
    value: string;
    /** Makes the tab an anchor section. */
    anchorSegments?: string[];
  } & /* @vue-ignore */ HTMLAttributes
>();
const { value: currentValue, setValue } = useSelectTabsContext();
const anchorRef = useAnchorLink(
  () => props.anchorSegments ?? false,
  () => setValue(props.value),
);
</script>

<template>
  <template v-if="value === currentValue">
    <AnchorSection v-if="anchorSegments" :segments="anchorSegments">
      <div :ref="anchorRef" v-bind="$attrs"><slot /></div>
    </AnchorSection>
    <div v-else :ref="anchorRef" v-bind="$attrs"><slot /></div>
  </template>
</template>
