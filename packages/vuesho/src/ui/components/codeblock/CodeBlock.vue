<script setup lang="ts">
import {
  computed,
  h,
  inject,
  useAttrs,
  useTemplateRef,
  type FunctionalComponent,
  type VNodeChild,
} from "vue";
import { cn } from "cn";
import { TabsKey } from "./context";
import CopyButton from "./CopyButton.vue";
import type { CodeBlockProps } from "./index";

defineOptions({ inheritAttrs: false });

const props = withDefaults(defineProps<CodeBlockProps>(), {
  allowCopy: true,
  keepBackground: false,
  viewportProps: () => ({}),
});
const slots = defineSlots<{
  default?: () => VNodeChild;
  title?: () => VNodeChild;
  icon?: () => VNodeChild;
  /** Replaces the wrapper of the copy button, which it receives as `children`, with its class. */
  actions?: (props: { class: string; children: FunctionalComponent }) => VNodeChild;
}>();
const attrs = useAttrs();
const inTab = inject(TabsKey, null) !== null;
const areaRef = useTemplateRef<HTMLDivElement>("area");
const allowCopy = computed(() => {
  if (props.allowCopy === "true") return true;
  if (props.allowCopy === "false") return false;
  return props.allowCopy;
});

const className = computed(() =>
  cn(
    inTab ? "bg-fd-secondary -mx-px -mb-px last:rounded-b-xl" : "my-4 bg-fd-card rounded-xl",
    props.keepBackground && "bg-(--shiki-light-bg) dark:bg-(--shiki-dark-bg)",

    "shiki relative border not-prose overflow-hidden text-sm",
    props.class,
  ),
);
const viewportClass = computed(() =>
  cn(
    "text-[0.8125rem] py-3.5 overflow-auto max-h-[600px] fd-scroll-container focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring",
    props.viewportProps.class,
  ),
);
const viewportRest = computed(() => {
  const { class: _class, style: _style, ...rest } = props.viewportProps;
  return rest;
});

/** Called while rendering, because attributes are not reactive. */
function viewportStyle() {
  // The source checks for `true`, but a template passes an attribute without a value as `""`.
  const lineNumbers = attrs["data-line-numbers"];
  return [
    {
      "--padding-right": !(props.title || slots.title) ? "calc(var(--spacing) * 8)" : undefined,
      counterSet:
        lineNumbers != null && lineNumbers !== false
          ? `line ${Number(attrs["data-line-numbers-start"] ?? 1) - 1}`
          : undefined,
    },
    props.viewportProps.style,
  ];
}

// The source's `Actions` receives the class of its place, and its default adds `empty:hidden`.
const titleActionsClass = "-me-2";
const actionsClass =
  "absolute top-2 right-2 z-2 backdrop-blur-lg rounded-lg text-fd-muted-foreground";
const defaultActionsClass = (className: string) => cn("empty:hidden", className);

// Rendered with `h()` so that the copy button receives the ref itself, which a template would unwrap.
const Copy = () => (allowCopy.value ? h(CopyButton, { containerRef: areaRef }) : null);
// The template renders `<figcaption>` as a dynamic component, because the template compiler warns about a
// `<figcaption>` inside a `<div>`.
</script>

<template>
  <figure dir="ltr" v-bind="$attrs" tabindex="-1" :class="className">
    <div
      v-if="title || $slots.title"
      class="flex text-fd-muted-foreground items-center gap-2 h-9.5 border-b px-4"
    >
      <div v-if="typeof icon === 'string'" class="[&_svg]:size-3.5" v-html="icon" />
      <slot v-else name="icon" />
      <component :is="'figcaption'" class="flex-1 truncate">
        <slot name="title">{{ title }}</slot>
      </component>
      <slot name="actions" :class="titleActionsClass" :children="Copy">
        <div :class="defaultActionsClass(titleActionsClass)"><Copy /></div>
      </slot>
    </div>
    <slot v-else name="actions" :class="actionsClass" :children="Copy">
      <div :class="defaultActionsClass(actionsClass)"><Copy /></div>
    </slot>
    <div
      ref="area"
      v-bind="viewportRest"
      tabindex="0"
      :class="viewportClass"
      :style="viewportStyle()"
    >
      <slot />
    </div>
  </figure>
</template>
