<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { Search } from "../../../../icons";
import { buttonVariants } from "../../../../components/ui/button";
import { useSearchContext } from "../../../../contexts/search";
import { useTranslations } from "../../../../translate";
import { cn } from "cn";
import type { SearchTriggerProps } from "./index";

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<SearchTriggerProps>(), { size: "icon-sm" });
const { open, setOpenSearch, enabled } = useSearchContext();
const t = useTranslations({ note: "search trigger" });
const label = computed(() => t("Open Search", { note: "aria-label" }));
const className = computed(() =>
  cn(
    buttonVariants({
      size: props.size,
      variant: props.variant === undefined ? (props.color ?? "ghost") : props.variant,
    }),
    props.class,
  ),
);

// Like the trigger of a Base UI dialog, it is expanded while the dialog it opened is open.
const openedHere = shallowRef(false);
const expanded = computed(() => openedHere.value && open.value);
watch(open, (open) => {
  if (!open) openedHere.value = false;
});

function onClick() {
  openedHere.value = true;
  setOpenSearch(true);
}
</script>

<template>
  <button
    v-if="!(hideIfDisabled && !enabled)"
    type="button"
    :class="className"
    data-search=""
    :aria-label="label"
    aria-haspopup="dialog"
    :aria-expanded="expanded"
    :aria-controls="expanded ? 'fd-search-dialog-content' : undefined"
    @click="onClick"
  >
    <Search />
  </button>
</template>
