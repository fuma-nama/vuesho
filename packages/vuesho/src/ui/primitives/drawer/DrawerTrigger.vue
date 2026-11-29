<script setup lang="ts">
import { computed, inject, useId, type ButtonHTMLAttributes } from "vue";
import { Primitive } from "reka-ui";
import { DrawerRootKey, type DrawerTriggerProps } from "./context";

/** A button that opens the drawer. Its slot receives `{ open }`. */
const props = withDefaults(defineProps<DrawerTriggerProps>(), {
  handle: undefined,
  as: "button",
  asChild: false,
});

const rootStore = inject(DrawerRootKey, null);
// A detached trigger reads the store of its handle, which is attached in the browser. Until then, the drawer counts as
// closed.
const store = computed(() => props.handle?.store.value ?? rootStore);
if (!props.handle && !rootStore)
  throw new Error(
    "Base UI: <Drawer.Trigger> must be used within <Drawer.Root> or provided with a handle.",
  );

const id = useId();
const openedByThis = computed(
  () => !!store.value?.open.value && store.value.activeTriggerId.value === id,
);
const popupId = computed(() => {
  if (!openedByThis.value) return undefined;
  const popup = store.value?.popupElement.value;
  return popup?.id || store.value?.floatingId;
});

// The attributes of the element that `as` or the child renders. Reka UI's `Primitive` declares only `as` and `asChild`,
// so the attributes are an object, which is typed here as those of the default `<button>`, and `checkUnknownProps`
// doesn't report them as unknown props.
const attributes = computed(
  (): ButtonHTMLAttributes & Record<`data-${string}`, string | undefined> => ({
    id,
    type: "button",
    "data-base-ui-click-trigger": "",
    "aria-haspopup": "dialog",
    "aria-expanded": openedByThis.value,
    "aria-controls": popupId.value,
    "data-popup-open": openedByThis.value ? "" : undefined,
  }),
);

function onClick() {
  const current = store.value;
  if (!current) return;
  current.setOpen(!current.open.value, id);
}
</script>

<template>
  <Primitive :as="as" :as-child="asChild" v-bind="attributes" @click="onClick">
    <slot :open="openedByThis" />
  </Primitive>
</template>
