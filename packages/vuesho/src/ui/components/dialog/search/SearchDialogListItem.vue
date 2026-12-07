<script setup lang="ts">
import {
  computed,
  onMounted,
  useTemplateRef,
  watch,
  type HTMLAttributes,
  type VNodeChild,
} from "vue";
import scrollIntoView from "scroll-into-view-if-needed";
import { ChevronRight, Hash } from "../../../icons";
import { useHighlightQuery, type SearchResultTable } from "../../../search";
import { cn } from "cn";
import { useSearch } from "./context";
import { toVNodes } from "../../../hast";
import type { SearchItemType } from "./index";
import { renderOptions, rowRenderOptions, tableRenderOptions } from "./markdown";

const props = defineProps<
  {
    class?: HTMLAttributes["class"];
    /** The table the item is a row of. */
    table?: SearchResultTable;
    item: SearchItemType;
  } & /* @vue-ignore */ HTMLAttributes
>();
const slots = defineSlots<{
  default?: () => VNodeChild;
  /** Renders the Markdown `content` of an item, in place of its `hastContent`. */
  renderMarkdown?: (props: { content: string }) => VNodeChild;
}>();

const element = useTemplateRef<HTMLDivElement>("element");
const { query, active: activeId } = useSearch();
const active = computed(() => activeId.value === props.item.id);
const highlightRef = useHighlightQuery(query);
const hastContent = computed<VNodeChild>(() => {
  const { item, table } = props;
  if (item.type === "action" || !("hastContent" in item)) return;
  if (!table) return toVNodes(item.hastContent, renderOptions);
  return toVNodes(item.hastContent, table.header ? rowRenderOptions : tableRenderOptions);
});

// Called while rendering, because it calls a slot.
function content(): VNodeChild {
  const { item } = props;
  if (item.type === "action") return item.node;
  if (slots.renderMarkdown && typeof item.content === "string") {
    return slots.renderMarkdown({ content: item.content });
  }
  if (!("hastContent" in item)) return item.content;
  return hastContent.value;
}

function Render({ node }: { node: VNodeChild }): VNodeChild {
  return node;
}

const className = computed(() =>
  cn(
    "cursor-default",
    props.table
      ? "col-span-full grid grid-cols-subgrid items-baseline px-3 py-1.5 not-first:border-t"
      : "relative shrink-0 px-2.5 py-2 text-sm overflow-hidden rounded-lg",
    active.value && "bg-fd-accent text-fd-accent-foreground",
    props.class,
  ),
);
const rowClassName = computed(() =>
  cn(
    "contents",
    !props.table?.header &&
      "*:first:font-medium *:first:text-fd-primary *:nth-2:text-xs *:not-first:text-fd-muted-foreground",
  ),
);
const contentClassName = computed(() => {
  const { type } = props.item;

  return cn(
    "prose prose-sm min-w-0",
    type === "text" && "ps-4",
    type === "heading" && "ps-8",
    type === "page" || type === "heading"
      ? "font-medium text-inherit"
      : "text-fd-popover-foreground/80",
  );
});

onMounted(() => {
  watch(
    active,
    (active) => {
      if (active && element.value) {
        scrollIntoView(element.value, {
          scrollMode: "if-needed",
          block: "nearest",
          boundary: element.value.closest('[role="listbox"]'),
        });
      }
    },
    { immediate: true, flush: "post" },
  );
});
</script>

<template>
  <div
    :id="`fd-search-option-${item.id}`"
    ref="element"
    role="option"
    :aria-selected="active"
    :class="className"
    @pointermove="activeId = item.id"
  >
    <slot>
      <Render v-if="item.type === 'action'" :node="content()" />
      <div v-else-if="table" :ref="highlightRef" :class="rowClassName">
        <Render :node="content()" />
      </div>
      <template v-else>
        <div class="inline-flex items-center text-fd-muted-foreground text-xs empty:hidden">
          <template v-for="(breadcrumb, i) in item.breadcrumbs" :key="i">
            <ChevronRight v-if="i > 0" class="size-4 rtl:rotate-180" />
            <Render :node="breadcrumb" />
          </template>
        </div>

        <div
          v-if="item.type !== 'page'"
          role="none"
          class="absolute inset-s-3 inset-y-0 w-px bg-fd-border"
        />
        <Hash
          v-if="item.type === 'heading'"
          class="absolute inset-s-6 top-2.5 size-4 text-fd-muted-foreground"
        />
        <div :ref="highlightRef" :class="contentClassName">
          <Render :node="content()" />
        </div>
      </template>
    </slot>
  </div>
</template>
