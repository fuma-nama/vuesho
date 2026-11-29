<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  useAttrs,
  useTemplateRef,
  type HTMLAttributes,
} from "vue";
import { FocusScope } from "reka-ui";
import {
  DrawerCssVars,
  popupStateAttributes,
  removeCSSVariableInheritance,
  useDrawerRootContext,
} from "./context";

/**
 * A container for the drawer contents. It renders a `<div>` element, traps the focus while the drawer is open, and
 * returns it to the trigger once it unmounts.
 */
defineOptions({ inheritAttrs: false });
defineProps</* @vue-ignore */ HTMLAttributes>();

const attrs = useAttrs();
const {
  open,
  transitionStatus,
  swipeDirection,
  swiping,
  floatingId,
  titleId,
  popupElement,
  setOpen,
} = useDrawerRootContext();
const scope = useTemplateRef<{ $el: HTMLElement }>("scope");

const id = computed(() => (attrs.id as string | undefined) ?? floatingId);
const stateAttributes = computed(() => ({
  ...popupStateAttributes(open.value, transitionStatus.value),
  "data-swipe-direction": swipeDirection.value,
  "data-swiping": swiping.value ? "" : undefined,
}));

// Arrow keys, `Home` and `End` don't propagate out of the popup.
const COMPOSITE_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End"]);
function onKeyDown(event: KeyboardEvent) {
  if (COMPOSITE_KEYS.has(event.key)) event.stopPropagation();
  // The focus is in the popup while it is open. A popup opened inside the drawer is portaled out of it, so its Escape
  // never reaches here.
  if (event.key === "Escape" && !event.isComposing) {
    event.stopPropagation();
    setOpen(false);
  }
}

function onMountAutoFocus(event: Event) {
  event.preventDefault();
  scope.value?.$el.focus({ preventScroll: true });
}

onMounted(() => {
  const el = scope.value?.$el;
  if (!el) return;
  removeCSSVariableInheritance();
  // Written outside of the render, because the viewport changes it while swiping.
  el.style.setProperty(DrawerCssVars.swipeMovementX, "0px");
  el.style.setProperty(DrawerCssVars.swipeMovementY, "0px");
  popupElement.value = el;
  // Computes the starting style before the root removes it, so the opening transition has a start.
  void el.offsetHeight;
});
onBeforeUnmount(() => {
  if (popupElement.value === scope.value?.$el) popupElement.value = null;
});
</script>

<template>
  <FocusScope ref="scope" as-child loop :trapped="open" @mount-auto-focus="onMountAutoFocus">
    <div
      v-bind="{ ...$attrs, ...stateAttributes }"
      :id="id"
      role="dialog"
      :aria-labelledby="titleId"
      tabindex="-1"
      data-base-ui-focusable=""
      @keydown="onKeyDown"
    >
      <slot />
    </div>
  </FocusScope>
</template>
