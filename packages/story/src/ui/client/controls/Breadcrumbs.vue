<script setup lang="ts">
import { computed } from "vue";
import { ArrowLeft, ChevronRight, RotateCcw } from "../../icons";
import { stringifyFieldKey, useDataEngine } from "@vuesho/stf";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import type { FieldEntry } from "../fields";
import { crumbClassName, easing, type Motion } from "./classes";
import SiblingSelect from "./SiblingSelect.vue";

/** The title of the arguments, which becomes the path to a nested field. */
const props = defineProps<{ stack: FieldEntry[] }>();
const emit = defineEmits<{ navigate: [stack: FieldEntry[], motion?: Motion]; reset: [] }>();
const t = useTranslations({ note: "story controls" });
const tField = useTranslations({ note: "story arguments form" });
const engine = useDataEngine();
const current = computed(() => props.stack.at(-1));

const resetClassName = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "ms-auto text-fd-muted-foreground [&_svg]:size-3.5",
);
const removeClassName = cn(
  buttonVariants({ variant: "ghost", size: "sm" }),
  "ms-auto shrink-0 text-fd-muted-foreground",
);
// It slides in from the start, and the title moves aside from the gutter of the fields.
const backClassName = computed(() =>
  cn(
    buttonVariants({ variant: "ghost" }),
    "size-6 shrink-0 p-0 text-fd-muted-foreground motion-safe:transition-[background-color,color,margin,opacity,visibility] [&_svg]:size-3.5",
    easing,
    current.value ? "-ms-1.25" : "invisible -ms-8.5 opacity-0",
  ),
);
const parentClassName = cn(crumbClassName, "font-mono");

function remove(entry: FieldEntry) {
  engine.value.delete(entry.fieldName);
  emit("navigate", props.stack.slice(0, -1));
}
</script>

<template>
  <nav
    :aria-label="t('Breadcrumb')"
    class="flex h-10 shrink-0 items-center gap-1 border-b ps-4 pe-1.5 text-[0.8125rem]"
  >
    <button
      type="button"
      :aria-label="t('Back')"
      :class="backClassName"
      @click="emit('navigate', stack.slice(0, -1))"
    >
      <ArrowLeft />
    </button>
    <ol class="flex min-w-0 items-center gap-0.5">
      <li class="flex shrink-0 items-center">
        <button v-if="current" type="button" :class="crumbClassName" @click="emit('navigate', [])">
          {{ t("Props") }}
        </button>
        <span v-else aria-current="page" class="px-1.5 py-1 text-fd-muted-foreground">
          {{ t("Props") }}
        </span>
      </li>
      <li
        v-for="(entry, i) in stack"
        :key="stringifyFieldKey(entry.fieldName)"
        class="flex min-w-0 items-center gap-0.5 last:shrink-0 motion-safe:transition-opacity motion-safe:starting:opacity-0"
      >
        <ChevronRight class="size-3.5 shrink-0 text-fd-muted-foreground/60" />
        <button
          v-if="i < stack.length - 1"
          type="button"
          :class="parentClassName"
          @click="emit('navigate', stack.slice(0, i + 1))"
        >
          {{ entry.name }}
        </button>
        <SiblingSelect
          v-else-if="entry.siblings && entry.siblings.length > 1"
          :entry="entry"
          :siblings="entry.siblings"
          @select="
            (sibling, motion) =>
              emit(
                'navigate',
                [...stack.slice(0, -1), { ...sibling, siblings: entry.siblings }],
                motion,
              )
          "
        />
        <span v-else aria-current="page" class="truncate px-1.5 py-1 font-mono font-medium">
          {{ entry.name }}
        </span>
      </li>
    </ol>
    <button
      v-if="!current"
      type="button"
      :aria-label="t('Reset')"
      :title="t('Reset')"
      :class="resetClassName"
      @click="emit('reset')"
    >
      <RotateCcw />
    </button>
    <button
      v-else-if="current.removal"
      type="button"
      :class="removeClassName"
      @click="remove(current)"
    >
      {{ current.removal === "remove" ? tField("Remove") : tField("Unset") }}
    </button>
  </nav>
</template>
