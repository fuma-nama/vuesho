<script setup lang="ts">
import { computed, type ButtonHTMLAttributes, type HTMLAttributes } from "vue";
import {
  TooltipContent,
  TooltipPortal,
  TooltipProvider,
  TooltipRoot,
  TooltipTrigger,
} from "reka-ui";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { cn } from "cn";

defineOptions({ inheritAttrs: false });

const props = defineProps<
  { label: string; class?: HTMLAttributes["class"] } & /* @vue-ignore */ Omit<
    ButtonHTMLAttributes,
    "aria-label"
  >
>();
const triggerClass = computed(() =>
  cn(
    buttonVariants({ variant: "ghost" }),
    "size-7 p-0 text-fd-muted-foreground [&_svg]:size-4",
    props.class,
  ),
);
// The tooltip of Base UI enters with a transition from `data-starting-style`, which `starting:` gives Reka's, and
// leaves with one to `data-ending-style`, which Reka holds open only for an animation.
const popupClass =
  "z-50 origin-(--transform-origin) rounded-md border bg-fd-popover px-2 py-1 text-xs text-fd-popover-foreground shadow-md transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=closed]:animate-fd-fade-out starting:scale-95 starting:opacity-0 motion-reduce:transition-none";
// Reka's tooltip needs a provider, which Base UI's doesn't, and its delay is Base UI's default, 600 ms.
</script>

<template>
  <TooltipProvider :delay-duration="600">
    <TooltipRoot>
      <TooltipTrigger as-child>
        <button v-bind="$attrs" :aria-label="label" :class="triggerClass">
          <slot />
        </button>
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent
          :collision-padding="5"
          side="bottom"
          :side-offset="6"
          :class="popupClass"
          :style="{ '--transform-origin': 'var(--reka-tooltip-content-transform-origin)' }"
        >
          {{ label }}
        </TooltipContent>
      </TooltipPortal>
    </TooltipRoot>
  </TooltipProvider>
</template>
