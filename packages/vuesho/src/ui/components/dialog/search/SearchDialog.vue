<script setup lang="ts">
import { computed, provide, shallowRef, toRef } from "vue";
import { DialogRoot } from "reka-ui";
import { useRouter } from "vuesho/client";
import { RootKey } from "./context";
import type { SearchDialogProps, SearchItemType } from "./index";

const props = withDefaults(defineProps<SearchDialogProps>(), { isLoading: false });
const emit = defineEmits<{
  "update:open": [open: boolean];
  "update:search": [v: string];
  select: [item: SearchItemType];
}>();

const router = useRouter();
const onOpenChange = (open: boolean) => emit("update:open", open);
const onSelect = (item: SearchItemType) => {
  if (item.type === "action") {
    item.onSelect();
  } else if (item.external) {
    window.open(item.url, "_blank")?.focus();
  } else {
    void router.push(item.url);
  }

  onOpenChange(false);
  emit("select", item);
};
provide(RootKey, {
  // Only the input and the items read the active item, so only they render again when it changes.
  active: shallowRef<string | null>(null),
  open: toRef(props, "open"),
  search: toRef(props, "search"),
  isLoading: toRef(props, "isLoading"),
  data: toRef(props, "data"),
  error: toRef(props, "error"),
  query: computed(() => (props.data ? props.data.query : props.search)),
  onOpenChange,
  onSearchChange: (v) => emit("update:search", v),
  onSelect,
});
</script>

<template>
  <DialogRoot :open="open" @update:open="onOpenChange">
    <slot />
  </DialogRoot>
</template>
