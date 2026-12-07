<script setup lang="ts">
import { computed, type HTMLAttributes } from "vue";
import * as Base from "vuesho/ui/components/sidebar/base";
import { cn } from "cn";
import { useHotKey } from "../../../../utils/hotkey";
import { useRemoveScroll } from "../../../../primitives/remove-scroll";

/** The other attributes reach the `<aside>`. */
defineOptions({ inheritAttrs: false });

const props = defineProps<{ class?: HTMLAttributes["class"] } & /* @vue-ignore */ HTMLAttributes>();
const { open, setOpen } = Base.useSidebar();

useHotKey(
  (e) => {
    if (e.key === "Escape") {
      setOpen(false);
      e.preventDefault();
    }
  },
  { enabled: open },
);

// This is `<RemoveScroll />` of the source, whose container is the root `<div>`.
useRemoveScroll(open);

const overlayClass = computed(() =>
  cn(
    "fixed inset-0 py-10 z-30 backdrop-blur-md bg-fd-background/60 transition-opacity duration-300 ease-[ease]",
    !open.value && "pointer-events-none opacity-0",
  ),
);
const contentClass = computed(() =>
  cn(
    "absolute top-0 min-h-0 inset-x-0 bottom-26 overflow-y-auto fd-scroll-container pr-(--removed-body-scroll-bar-size,0) py-16 mask-[linear-gradient(to_bottom,transparent,white_--spacing(14),white_calc(100%---spacing(14)),transparent)] transition-[translate,opacity] duration-400 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none lg:text-sm",
    !open.value && "translate-y-[80%] opacity-0",
  ),
);
const asideClass = computed(() => cn("mx-auto sm:max-w-[400px]", props.class));
</script>

<template>
  <div>
    <div :class="overlayClass" :inert="!open" @click="setOpen(false)">
      <div :class="contentClass">
        <aside id="nd-sidebar" :class="asideClass" v-bind="$attrs" @click.stop>
          <slot />
        </aside>
      </div>
    </div>
  </div>
</template>
