<script setup lang="ts">
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, XIcon } from "../../icons";
import { computed, shallowRef, useId } from "vue";
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui";
import { cn } from "cn";
import {
  addMonths,
  formatRangeLabel,
  isInRange,
  monthGrid,
  parseISO,
  startOfMonth,
  WEEKDAYS,
  type DateRange,
} from "./utils";

const props = defineProps<{ value: DateRange }>();
const emit = defineEmits<{ change: [value: DateRange] }>();

const open = shallowRef(false);
const visible = shallowRef(startOfMonth(parseISO(props.value.from) ?? new Date()));
const hover = shallowRef<string | undefined>();

const days = computed(() => monthGrid(visible.value));
const label = computed(() => formatRangeLabel(props.value));
const active = computed(() => Boolean(props.value.from || props.value.to));

function selectDay(iso: string) {
  const { value } = props;
  // first click or completed range → start new range
  if (!value.from || (value.from && value.to)) {
    emit("change", { from: iso, to: undefined });
    return;
  }
  if (iso < value.from) emit("change", { from: iso, to: value.from });
  else emit("change", { from: value.from, to: iso });
}

function clear() {
  emit("change", {});
  hover.value = undefined;
}

const previewTo = computed(() =>
  props.value.from && !props.value.to ? hover.value : props.value.to,
);
const monthLabel = computed(() =>
  visible.value.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" }),
);
// Base UI's title of a popover is a heading that labels the popup, which Reka UI has no part for. Reka UI labels the
// content with its trigger instead, so the content renders the popup as its child, whose own attributes win.
const titleId = useId();

const triggerClass = computed(() =>
  cn(
    "inline-flex text-start items-center gap-2 rounded-lg border px-2 py-1.5 text-sm transition-colors",
    active.value
      ? "bg-fd-primary/10 text-fd-primary"
      : "bg-fd-secondary text-fd-muted-foreground hover:bg-fd-accent hover:text-fd-accent-foreground",
  ),
);
// The class of Base UI's positioner (`z-50 outline-none`) is on the content, because Reka UI gives its wrapper the
// z-index of the content. Base UI transitions the popup from `data-starting-style` to `data-ending-style`, while Reka UI
// waits for a CSS animation before it unmounts the content. So the start is `@starting-style`, and the end is an
// animation of the closed state.
const contentClass =
  "z-50 outline-none origin-(--reka-popover-content-transform-origin) rounded-xl border border-fd-border bg-fd-popover p-3 text-fd-popover-foreground shadow-lg transition-[transform,scale,opacity] starting:scale-95 starting:opacity-0 data-[state=closed]:animate-fd-popover-out";

function dayClass(day: string) {
  const inRange = isInRange(day, props.value.from, previewTo.value);
  const isStart = day === props.value.from;
  const isEnd =
    day === (props.value.to ?? (props.value.from && !props.value.to ? hover.value : undefined));
  const isEdge = isStart || isEnd;
  return cn(
    "relative size-8 rounded-lg text-sm tabular-nums transition-colors",
    inRange && !isEdge && "bg-fd-primary/15 text-fd-foreground",
    isEdge && "bg-fd-primary text-fd-primary-foreground",
    !inRange && !isEdge && "text-fd-foreground hover:bg-fd-accent hover:text-fd-accent-foreground",
  );
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverTrigger :class="triggerClass">
      <CalendarIcon class="size-3.5 shrink-0" />
      <span class="tabular-nums truncate">{{ label }}</span>
    </PopoverTrigger>

    <PopoverPortal>
      <PopoverContent :side-offset="8" align="start" as-child>
        <div :aria-labelledby="titleId" :class="contentClass">
          <div class="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Previous month"
              class="rounded-lg p-1.5 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
              @click="visible = addMonths(visible, -1)"
            >
              <ChevronLeftIcon class="size-4" />
            </button>
            <h2 :id="titleId" class="text-sm font-medium">{{ monthLabel }}</h2>
            <button
              type="button"
              aria-label="Next month"
              class="rounded-lg p-1.5 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
              @click="visible = addMonths(visible, 1)"
            >
              <ChevronRightIcon class="size-4" />
            </button>
          </div>

          <div
            class="mb-1 grid grid-cols-7 gap-0.5 text-center text-[0.65rem] font-medium text-fd-muted-foreground"
          >
            <span v-for="d in WEEKDAYS" :key="d" class="py-1">{{ d }}</span>
          </div>

          <div class="grid grid-cols-7 gap-0.5" @mouseleave="hover = undefined">
            <template v-for="(day, i) in days" :key="day ?? `e-${i}`">
              <span v-if="!day" />
              <button
                v-else
                type="button"
                :class="dayClass(day)"
                @click="selectDay(day)"
                @mouseenter="hover = day"
              >
                {{ Number(day.slice(8)) }}
              </button>
            </template>
          </div>

          <div class="mt-3 flex items-center justify-between gap-2 border-t border-fd-border pt-2">
            <p class="text-xs text-fd-muted-foreground">
              {{ value.from && !value.to ? "Select end date" : "Pick a date range" }}
            </p>
            <button
              v-if="active"
              type="button"
              class="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
              @click="clear"
            >
              <XIcon class="size-3" />
              Clear
            </button>
          </div>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
