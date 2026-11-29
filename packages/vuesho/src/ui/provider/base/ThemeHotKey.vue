<script setup lang="ts">
import { nextTick } from "vue";
import { useColorMode } from "vuesho/client";
import { useHotKey } from "../../utils/hotkey";

/** Toggles between the light and dark color modes with a hotkey. */
const props = defineProps<{ hotKey: string | ((e: KeyboardEvent) => boolean) }>();
const { preference, isDark } = useColorMode();

useHotKey(
  (e) => {
    const hotKey = props.hotKey;
    // A custom function handles its own modifiers.
    const matched =
      typeof hotKey === "string"
        ? !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === hotKey.toLowerCase()
        : hotKey(e);
    if (!matched) return;

    e.preventDefault();
    const next = isDark.value ? "light" : "dark";
    if (document?.startViewTransition) {
      document.startViewTransition(() => {
        preference.value = next;
        return nextTick();
      });
    } else {
      preference.value = next;
    }
  },
  { ignoreTyping: true },
);
</script>

<template>
  <slot />
</template>
