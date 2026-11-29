<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, watch } from "vue";
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from "reka-ui";
import {
  closePopupOnLeave,
  openPopupOnHover,
  hide,
  getPopupState,
  register,
  unregister,
  type PopupSlot,
  type PopupState,
} from "./context";

// Every trigger of the page shares these popovers, while the source renders one popup per token (`Popup` of `src/ui`).
// For 214 names in 10 code blocks, one popup per name hydrates in 69 ms with 10.6 MB of heap, against 8 ms and 1.6 MB
// for these shared popovers, and 4 ms and 1.1 MB without Twoslash (Chrome at 4x CPU, median of 11 runs).

const props = defineProps<{
  /** The code block's ID. The trigger of popup `i`, a button in the code's HTML, has the ID `${id}-${i}`. */
  id: string;
  /** The HTML of each of the code block's popups. */
  popups: string[];
}>();

const block = Symbol(props.id);
const state = shallowRef<PopupState>();
onMounted(() => {
  register(block, props.id, props.popups);
  state.value = getPopupState();
});
onBeforeUnmount(() => unregister(block));
// In development, the code block changes when its page changes.
watch(
  () => [props.id, props.popups] as const,
  ([id, popups]) => {
    unregister(block);
    register(block, id, popups);
  },
);

const className = "fd-twoslash-popover nd-copy-ignore";

const contents: (HTMLElement | undefined)[] = [];
// The popup mounts after its popover opens, and only then can its trigger control it.
const createContentRef = (i: number) => (element: unknown) => {
  contents[i] = element instanceof HTMLElement ? element : undefined;
  const { trigger, open } = state.value!.slots[i]!;
  if (trigger) setState(trigger, open, contents[i]?.id);
};
/** The trigger each popover showed, whose state it set. */
const shown: (HTMLElement | undefined)[] = [];

// The trigger gets the state that Reka's trigger has, since the button is HTML of the code, which Vue doesn't render.
watch(
  () => state.value?.slots.map((slot) => [slot.trigger, slot.open] as const) ?? [],
  (slots) => {
    slots.forEach(([trigger, open], i) => {
      const previous = shown[i];
      if (previous && previous !== trigger) setState(previous, false);
      shown[i] = trigger;
      if (trigger) setState(trigger, open, contents[i]?.id);
    });
  },
  { flush: "post" },
);

function setState(trigger: HTMLElement, open: boolean, contentId?: string) {
  trigger.setAttribute("aria-expanded", String(open));
  trigger.setAttribute("data-state", open ? "open" : "closed");
  if (open && contentId) trigger.setAttribute("aria-controls", contentId);
  else trigger.removeAttribute("aria-controls");
}

function onOpenChange(slot: PopupSlot, open: boolean) {
  if (!open && slot.trigger) hide(slot.trigger);
}

/** The trigger toggles its popup on click, so a click on it doesn't count as outside the popup. */
function onInteractOutside(slot: PopupSlot, event: Event) {
  if (event.target instanceof Node && slot.trigger?.contains(event.target)) event.preventDefault();
}
</script>

<template>
  <template v-if="state?.leader === block">
    <PopoverRoot
      v-for="(slot, i) in state.slots"
      :key="i"
      :open="slot.open"
      @update:open="onOpenChange(slot, $event)"
    >
      <PopoverAnchor :reference="slot.trigger" as-child />
      <PopoverPortal>
        <!-- The focus stays where it is: it moves neither into the popup when it opens, nor back when it closes. -->
        <PopoverContent
          :collision-padding="5"
          as-child
          side="bottom"
          align="center"
          :side-offset="4"
          :class="className"
          @open-auto-focus.prevent
          @close-auto-focus.prevent
          @interact-outside="onInteractOutside(slot, $event)"
        >
          <div
            :ref="createContentRef(i)"
            :aria-labelledby="slot.trigger?.id"
            @pointerenter="openPopupOnHover(slot.trigger!, $event)"
            @pointerleave="closePopupOnLeave(slot.trigger!, $event)"
            v-html="slot.html"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </template>
</template>
