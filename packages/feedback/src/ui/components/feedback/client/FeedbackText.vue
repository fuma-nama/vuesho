<script setup lang="ts">
import {
  autoUpdate,
  flip,
  offset,
  shift,
  useFloating,
  type VirtualElement,
} from "@floating-ui/vue";
import { computed, onMounted, onUnmounted, shallowRef, useTemplateRef } from "vue";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { CornerDownRightIcon } from "../../../icons";
import type { BlockFeedback } from "../schema";
import type { FeedbackAction } from "./send";
import FeedbackTextForm from "./FeedbackTextForm.vue";

/**
 * Feedback on the text a reader selects in a block of the page: an element with an id and `data-block="feedback"`,
 * which `feedbackPlugin()` gives the blocks with `onTextFeedbackAction`.
 */
const props = defineProps<{ action: FeedbackAction<BlockFeedback> }>();

const t = useTranslations({ note: "feedback popover" });
const popup = shallowRef<{
  mode: "tooltip" | "expanded";
  blockId: string;
  selection: string;
  range: Range;
} | null>(null);

const container = useTemplateRef<HTMLDivElement>("container");
const reference = shallowRef<VirtualElement | null>(null);
const floating = useTemplateRef<HTMLElement>("floating");
const { floatingStyles } = useFloating(reference, floating, {
  open: () => popup.value !== null,
  placement: "bottom",
  middleware: [offset(6), flip(), shift({ padding: 8 })],
  whileElementsMounted: autoUpdate,
});

const popupClass = computed(() =>
  cn(
    "not-prose z-40 text-sm bg-fd-popover text-fd-popover-foreground border overflow-hidden shadow-lg rounded-xl w-30 h-9.5 box-content transition-[width,height]",
    popup.value?.mode === "expanded" ? "w-[300px] h-32 max-w-[98vw]" : "select-none",
  ),
);
const tooltipClass = cn(buttonVariants({ variant: "ghost", size: "sm" }), "size-full gap-1.5");

function expandPopup() {
  if (popup.value?.mode !== "tooltip") return;

  const highlight = new Highlight(popup.value.range);
  CSS.highlights.set("fd-feedback-text", highlight);

  popup.value = { ...popup.value, mode: "expanded" };
}

function closePopup() {
  if (popup.value?.mode === "expanded") {
    CSS.highlights.delete("fd-feedback-text");
  }

  popup.value = null;
}

function updateSelectionPopover() {
  if (popup.value && popup.value.mode === "expanded") return;

  const element = container.value;
  const selection = window.getSelection();

  if (!element || !selection || selection.isCollapsed || selection.rangeCount === 0) {
    closePopup();
    return;
  }

  const range = selection.getRangeAt(0).cloneRange();
  if (!element.contains(range.commonAncestorContainer)) {
    closePopup();
    return;
  }

  const selectionText = selection.toString().trim();
  // also prevent cross-paragraph selection
  if (selectionText.length === 0 || selectionText.includes("\n")) {
    closePopup();
    return;
  }

  const start =
    range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
  const blockId = start?.closest('[data-block="feedback"]')?.id;
  if (!blockId) {
    closePopup();
    return;
  }

  reference.value = {
    getBoundingClientRect() {
      return range.getBoundingClientRect();
    },
    contextElement: element,
  };

  popup.value = { mode: "tooltip", range, selection: selectionText, blockId };
}

function closeOnEscape(event: KeyboardEvent) {
  if (popup.value === null) return;
  if (event.key === "Escape") closePopup();
}

function closeOnPointerDown(event: PointerEvent) {
  const target = event.target;
  if (popup.value === null || !(target instanceof Node)) return;

  if (
    floating.value?.contains(target) ||
    (popup.value.mode === "tooltip" && container.value?.contains(target))
  ) {
    return;
  }

  closePopup();
}

let frame: number | null = null;

function scheduleSelectionPopover() {
  if (frame !== null) window.cancelAnimationFrame(frame);

  frame = window.requestAnimationFrame(() => {
    frame = null;
    updateSelectionPopover();
  });
}

onMounted(() => {
  document.addEventListener("selectionchange", scheduleSelectionPopover);
  document.addEventListener("keydown", closeOnEscape);
  document.addEventListener("pointerdown", closeOnPointerDown);
});

onUnmounted(() => {
  document.removeEventListener("keydown", closeOnEscape);
  document.removeEventListener("pointerdown", closeOnPointerDown);
  document.removeEventListener("selectionchange", scheduleSelectionPopover);
  if (frame !== null) window.cancelAnimationFrame(frame);
});
</script>

<template>
  <div
    ref="container"
    class="prose-no-margin [&_::highlight(fd-feedback-text)]:bg-fd-primary [&_::highlight(fd-feedback-text)]:text-fd-primary-foreground"
  >
    <slot />
  </div>

  <div v-if="popup" ref="floating" :class="popupClass" :style="floatingStyles">
    <div v-if="popup.mode === 'tooltip'" class="w-30 h-9.5 p-1">
      <button :class="tooltipClass" @click="expandPopup">
        <CornerDownRightIcon class="size-4 text-fd-muted-foreground" />
        {{ t("Feedback") }}
      </button>
    </div>
    <FeedbackTextForm
      v-else
      :action="props.action"
      :block-id="popup.blockId"
      :selection="popup.selection"
      class="p-2 w-[300px] h-32 max-w-[98vw] animate-fd-fade-in"
      @close="closePopup"
    />
  </div>
</template>
