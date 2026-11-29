<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import { DialogContent, DialogPortal, DialogTitle } from "reka-ui";
import { useTranslations } from "../../../translate";
import { cn } from "cn";

defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const t = useTranslations({ note: "search dialog" });
const className = computed(() =>
  cn(
    "fixed left-1/2 top-4 md:top-[calc(50%-250px)] z-50 w-[calc(100%-1rem)] max-w-screen-sm -translate-x-1/2 rounded-xl border bg-fd-popover text-fd-popover-foreground shadow-2xl overflow-hidden data-[state=closed]:animate-fd-dialog-out data-[state=open]:animate-fd-dialog-in focus-visible:outline-hidden",
    // A line above each child after the first, except an empty one, like an empty list or footer.
    "*:not-first:border-t *:data-[empty=true]:border-t-0",
    props.class,
  ),
);

// Reka UI's event doesn't tell the interaction type, so the input is focused without scrolling for touch too.
function onOpenAutoFocus(e: Event) {
  const input = (e.target as HTMLElement).querySelector<HTMLInputElement>(
    "input[data-fd-search-dialog-input]",
  );
  if (!input) return;

  input.focus({ preventScroll: true });
  e.preventDefault();
}

// An Escape that cancels the text an IME composes doesn't close the dialog, as in Base UI, whose dialog skips it and
// Reka UI's doesn't.
function onEscapeKeyDown(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) e.preventDefault();
}
</script>

<template>
  <DialogPortal>
    <DialogContent as-child @open-auto-focus="onOpenAutoFocus" @escape-key-down="onEscapeKeyDown">
      <div
        id="fd-search-dialog-content"
        :aria-describedby="undefined"
        :class="className"
        v-bind="$attrs"
      >
        <slot />
        <DialogTitle class="hidden">{{ t("Search") }}</DialogTitle>
      </div>
    </DialogContent>
  </DialogPortal>
</template>
