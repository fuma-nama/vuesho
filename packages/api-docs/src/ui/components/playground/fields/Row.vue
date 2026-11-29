<script setup lang="ts">
import { computed } from "vue";
import { cn } from "cn";
import { PopoverPortal } from "reka-ui";
import * as HoverPopover from "../../../primitives/hover-popover";

/**
 * A field in the editor: its name, its input filling the cell, then its type and actions. The slot `info` is a card
 * opened from the name, like the description of the field, and `aside` goes after the cell in a column of its own, like
 * the type and actions of the field.
 */
const props = withDefaults(
  defineProps<{
    name: string;
    required?: boolean;
    /** The id of the control that `name` labels. */
    htmlFor?: string;
    /** A cell without input, not highlighted on hover. */
    readOnly?: boolean;
    /** A field out of the request, with its name muted. */
    quiet?: boolean;
  }>(),
  { required: false, readOnly: false, quiet: false },
);
defineSlots<{ default?: () => unknown; info?: () => unknown; aside?: () => unknown }>();

const nameClassName = computed(() =>
  cn(
    "truncate font-mono text-[0.8125rem]",
    props.quiet ? "text-fd-muted-foreground" : "text-fd-foreground",
  ),
);
const triggerClassName = computed(() =>
  cn(
    nameClassName.value,
    "cursor-help rounded-sm decoration-dotted underline-offset-4 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-fd-ring data-[state=open]:underline",
  ),
);
const className = computed(() =>
  cn(
    "group/row grid grid-cols-[minmax(0,1fr)_auto] border-b transition-colors last:border-b-0 @max-sm:pb-3 @sm:min-h-10 @sm:grid-cols-[minmax(9rem,1fr)_minmax(0,2fr)]",
    // The field is the unit of a table, so it highlights as a whole.
    !props.readOnly && "hover:bg-fd-accent/40 has-focus-visible:bg-fd-secondary",
  ),
);
// The popup transitions from `@starting-style`, and Reka UI waits for the animation of the closed state to unmount it.
const popupClassName =
  "z-50 w-72 max-w-[calc(100vw-2rem)] origin-(--reka-popover-content-transform-origin) wrap-break-word rounded-xl border bg-fd-popover p-3 text-fd-popover-foreground shadow-lg outline-hidden transition-[opacity,scale] duration-150 ease-out data-[state=closed]:animate-fd-popover-out starting:scale-95 starting:opacity-0 motion-reduce:transition-none";
</script>

<template>
  <div :class="className">
    <div class="flex min-w-0 items-center gap-1 py-2 ps-4 pe-3 @max-sm:pb-1.5">
      <HoverPopover.Root v-if="$slots.info">
        <label :for="htmlFor" class="sr-only">{{ name }}</label>
        <HoverPopover.Trigger
          :delay="200"
          :close-delay="100"
          :title="name"
          :class="triggerClassName"
        >
          {{ name }}
        </HoverPopover.Trigger>
        <PopoverPortal>
          <HoverPopover.Content
            side="bottom"
            align="start"
            :side-offset="6"
            :class="popupClassName"
          >
            <slot name="info" />
          </HoverPopover.Content>
        </PopoverPortal>
      </HoverPopover.Root>
      <label v-else :for="htmlFor" :title="name" :class="nameClassName">{{ name }}</label>
      <span v-if="required" class="-ms-0.5 text-red-400">*</span>
    </div>
    <!-- When stacked, the aside sits on the line of the name, above the value. -->
    <div class="contents @sm:flex @sm:min-w-0">
      <div
        class="col-span-full row-start-2 flex min-h-9 min-w-0 flex-1 items-stretch text-[0.8125rem] @max-sm:mx-4 @max-sm:overflow-hidden @max-sm:rounded-lg @max-sm:border @max-sm:bg-fd-secondary/50 @sm:min-h-10 @sm:border-s"
      >
        <slot />
      </div>
      <div
        v-if="$slots.aside"
        class="col-start-2 row-start-1 flex shrink-0 items-center pe-4 @max-sm:pt-2 @max-sm:pb-1.5"
      >
        <slot name="aside" />
      </div>
    </div>
  </div>
</template>
