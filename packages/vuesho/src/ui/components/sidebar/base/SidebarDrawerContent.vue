<script setup lang="ts">
import { computed, shallowRef, watch, type HTMLAttributes } from "vue";
import { cn } from "cn";
import { useSidebar } from "./context";

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const { open, mode } = useSidebar();
const hidden = shallowRef(!open.value);
let returnFocus: HTMLElement | null = null;

watch(open, (open) => {
  if (open) hidden.value = false;
});

const className = computed(() => cn(!open.value && hidden.value && "invisible", props.class));

function onFocus(e: FocusEvent) {
  const aside = e.currentTarget as HTMLElement;

  if (!(e.relatedTarget instanceof Node && aside.contains(e.relatedTarget)))
    returnFocus = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null;
}

function onAnimationEnd(e: AnimationEvent) {
  // The folders inside animate with keyframes, where Base UI's use transitions, and their `animationend` bubbles here
  // before the drawer's own animation ends.
  if (open.value || e.target !== e.currentTarget) return;
  // Return focus before the drawer is hidden, so that it isn't lost.
  if ((e.currentTarget as HTMLElement).contains(document.activeElement)) returnFocus?.focus();
  hidden.value = true;
}
</script>

<template>
  <aside
    v-if="mode === 'drawer'"
    id="nd-sidebar-mobile"
    :data-state="open ? 'open' : 'closed'"
    :class="className"
    @focusin="onFocus"
    @animationend="onAnimationEnd"
  >
    <slot />
  </aside>
</template>
