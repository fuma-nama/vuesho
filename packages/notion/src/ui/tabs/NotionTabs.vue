<script setup lang="ts">
import { computed, type PropType, type VNodeChild } from "vue";
import { TabsContent, TabsList, TabsRoot, TabsTrigger } from "reka-ui";

// `tabs` holds the ids of the tabs of a `tab` block, and the slots give the label, the icon and the panel of each.
const props = defineProps({
  id: { type: String, required: true },
  tabs: { type: Array as PropType<string[]>, required: true },
});
defineSlots<{
  label(props: { id: string }): VNodeChild;
  icon(props: { id: string }): VNodeChild;
  default(props: { id: string }): VNodeChild;
}>();
const defaultValue = computed(() => props.tabs[0]);
const rootClass =
  "my-5 overflow-hidden rounded-xl border border-fd-border bg-fd-secondary text-fd-secondary-foreground";
const triggerClass =
  "inline-flex min-h-11 min-w-max items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-fd-muted-foreground outline-hidden transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground focus-visible:ring-2 focus-visible:ring-fd-ring data-[state=active]:bg-fd-background data-[state=active]:text-fd-foreground";
const panelClass =
  "rounded-b-xl bg-fd-background p-4 text-[0.9375rem] text-fd-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring";
// The tabs of Base UI in the source activate on click, not on focus, and `keepMounted` keeps the panels of the other
// tabs in the DOM, so these tabs do the same.
</script>

<template>
  <TabsRoot
    v-if="defaultValue"
    :default-value="defaultValue"
    activation-mode="manual"
    :unmount-on-hide="false"
    as-child
  >
    <div :id="id" :class="rootClass" data-notion-block="tabs">
      <TabsList class="flex gap-1 overflow-x-auto border-b border-fd-border p-1">
        <TabsTrigger v-for="tab in tabs" :key="tab" :class="triggerClass" :value="tab">
          <slot name="icon" :id="tab" />
          <slot name="label" :id="tab" />
        </TabsTrigger>
      </TabsList>
      <TabsContent v-for="tab in tabs" :key="tab" :class="panelClass" :value="tab">
        <slot :id="tab" />
      </TabsContent>
    </div>
  </TabsRoot>
</template>
