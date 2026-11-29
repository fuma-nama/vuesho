<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, type PropType } from "vue";
import { ChevronRightIcon } from "../../../icons";
import { useSchemaUI, type SchemaUnion } from "@vuesho/api-docs/json-schema";
import { cn } from "cn";
import { useTranslations } from "vuesho/ui/translate";
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from "reka-ui";
import { chevronClassName, countCollapsed, crumbClassName, formatName } from "./context";
import UnionSelect from "./UnionSelect.vue";

/**
 * The path from `from`. The crumbs between the first and the last collapse into a menu when they don't fit.
 */
const props = defineProps({
  from: { type: Number, required: true },
  unions: { type: Array as PropType<SchemaUnion[]>, required: true },
});
const emit = defineEmits<{ back: [index: number] }>();
const t = useTranslations({ note: "schema UI" });
const { path } = useSchemaUI();
const last = computed(() => path.value.length - 1);
const collapsed = shallowRef(0);
const hidden = computed(() => Math.min(collapsed.value, Math.max(0, last.value - props.from - 1)));
const crumbs = computed(() => {
  const out: { index: number; name: string }[] = [];
  for (let i = props.from; i <= last.value; i++)
    out.push({ index: i, name: formatName(path.value[i]!.name) });
  return out;
});
const menuItems = computed(() =>
  crumbs.value.filter(({ index }) => index > props.from && index <= props.from + hidden.value),
);
const shown = computed(() => crumbs.value.filter((crumb) => !menuItems.value.includes(crumb)));
// The copy is remounted for other crumbs, to measure them.
const names = computed(() => crumbs.value.map(({ name }) => `${name}\0`).join(""));

// The hidden copy of all crumbs is measured when it renders, and again when it is resized.
let measured: HTMLElement | undefined;
let observer: ResizeObserver | undefined;
function measure(copy: unknown) {
  const element = copy instanceof HTMLElement ? copy : undefined;
  if (element === measured) return;
  observer?.disconnect();
  observer = undefined;
  measured = element;
  if (!element) return;

  const parent = element.parentElement!;
  const after = element.previousElementSibling!;
  const update = () =>
    (collapsed.value = countCollapsed(
      element,
      parent.clientWidth - after.getBoundingClientRect().width,
    ));
  observer = new ResizeObserver(update);
  update();
  observer.observe(parent);
  observer.observe(after);
}
onBeforeUnmount(() => observer?.disconnect());

function copyClass(index: number) {
  return cn("px-1.5 py-1", index === last.value && "font-medium");
}

// The root has margins instead of paddings, so `clientWidth` is the space of the crumbs.
function crumbClass(index: number) {
  return cn(
    "flex items-center gap-0.5 overflow-hidden",
    index > props.from && "motion-safe:transition-opacity motion-safe:starting:opacity-0",
  );
}
</script>

<template>
  <div class="relative ms-1.5 me-1 flex h-9 min-w-0 flex-1 items-center font-mono text-[0.8125rem]">
    <!-- The space is shared equally, so only the crumbs longer than their share truncate. -->
    <ol class="grid min-w-0 auto-cols-[minmax(0,max-content)] grid-flow-col items-center">
      <template v-for="(crumb, i) in shown" :key="crumb.index">
        <li :class="crumbClass(crumb.index)">
          <ChevronRightIcon v-if="crumb.index > from" :class="chevronClassName" />
          <button
            v-if="crumb.index < last"
            type="button"
            :class="crumbClassName"
            @click="emit('back', crumb.index)"
          >
            {{ crumb.name }}
          </button>
          <span v-else aria-current="page" class="truncate px-1.5 py-1 font-medium">
            {{ crumb.name }}
          </span>
        </li>
        <li v-if="i === 0 && menuItems.length > 0" class="flex items-center gap-0.5">
          <ChevronRightIcon :class="chevronClassName" />
          <DropdownMenuRoot>
            <DropdownMenuTrigger as-child>
              <button :aria-label="t('Show Path', { note: 'aria-label' })" :class="crumbClassName">
                …
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuPortal>
              <DropdownMenuContent
                :collision-padding="5"
                align="start"
                :side-offset="4"
                class="z-50 flex max-h-(--reka-dropdown-menu-content-available-height) max-w-72 min-w-40 origin-(--reka-dropdown-menu-content-transform-origin) flex-col overflow-y-auto rounded-xl border bg-fd-popover p-1 font-mono text-[0.8125rem] text-fd-popover-foreground shadow-lg outline-hidden transition-[opacity,scale] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] data-[state=closed]:animate-fd-popover-out starting:scale-95 starting:opacity-0 motion-reduce:transition-none"
              >
                <DropdownMenuItem
                  v-for="item in menuItems"
                  :key="item.index"
                  class="truncate rounded-md px-2 py-1.5 outline-hidden data-highlighted:bg-fd-accent data-highlighted:text-fd-accent-foreground"
                  @select="emit('back', item.index)"
                >
                  {{ item.name }}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenuPortal>
          </DropdownMenuRoot>
        </li>
      </template>
    </ol>
    <div class="flex min-w-0 items-center gap-0.5">
      <template v-for="(union, depth) in unions" :key="depth">
        <ChevronRightIcon :class="chevronClassName" />
        <UnionSelect :union="union" />
      </template>
    </div>
    <ol :key="names" :ref="measure" aria-hidden="true" class="invisible absolute top-0 flex w-max">
      <li v-for="crumb in crumbs" :key="crumb.index" class="flex items-center gap-0.5">
        <ChevronRightIcon v-if="crumb.index > from" :class="chevronClassName" />
        <span :class="copyClass(crumb.index)">{{ crumb.name }}</span>
      </li>
      <li class="flex items-center gap-0.5">
        <ChevronRightIcon :class="chevronClassName" />
        <span class="px-1.5 py-1">…</span>
      </li>
    </ol>
  </div>
</template>
