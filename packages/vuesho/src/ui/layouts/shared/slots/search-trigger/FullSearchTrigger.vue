<script setup lang="ts">
import { computed, shallowRef, watch } from "vue";
import { Search } from "../../../../icons";
import { useSearchContext } from "../../../../contexts/search";
import { useTranslations } from "../../../../translate";
import { cn } from "cn";
import { RenderNode } from "../..";
import type { FullSearchTriggerProps } from "./index";

const props = defineProps<FullSearchTriggerProps>();
const { enabled, hotKey, open, setOpenSearch } = useSearchContext();
const t = useTranslations({ note: "search trigger" });
const className = computed(() =>
  cn(
    "inline-flex items-center gap-2 rounded-lg border bg-fd-secondary/50 p-1.5 ps-2 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground",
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
    data-search-full=""
    :class="className"
    aria-haspopup="dialog"
    :aria-expanded="expanded"
    :aria-controls="expanded ? 'fd-search-dialog-content' : undefined"
    @click="onClick"
  >
    <Search class="size-4" />{{ t("Search") }}
    <div class="ms-auto inline-flex gap-0.5">
      <kbd v-for="(k, i) in hotKey" :key="i" class="rounded-md border bg-fd-background px-1.5">
        <RenderNode :node="k.display" />
      </kbd>
    </div>
  </button>
</template>
