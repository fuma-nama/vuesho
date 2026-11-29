<script setup lang="ts">
import {
  computed,
  onMounted,
  shallowRef,
  watch,
  type HTMLAttributes,
  type TextareaHTMLAttributes,
  type VNodeChild,
} from "vue";
import type { Highlighter } from "vuesho/highlight";
import { toVNodes } from "vuesho/ui/hast";
import { cn } from "cn";
import { useRenderContext } from "@vuesho/graphql/client";
import { loadHighlighter } from "./highlighter";

/**
 * A plain text editor with syntax highlighting, which lays a transparent `<textarea>` over the highlighted code. Its
 * attributes go to the textarea, like `aria-label`.
 */
defineOptions({ inheritAttrs: false });
const props = defineProps<
  { value: string; lang: string; class?: HTMLAttributes["class"] } & /* @vue-ignore */ Omit<
    TextareaHTMLAttributes,
    "value" | "onChange"
  >
>();
const emit = defineEmits<{ "update:value": [value: string] }>();
const { highlighter } = useRenderContext();

const sharedClass =
  "px-4 py-3 font-mono text-[0.8125rem] leading-relaxed whitespace-pre-wrap wrap-break-word";
const className = computed(() =>
  cn("relative ring-fd-ring ring-inset transition-shadow has-focus-visible:ring-1", props.class),
);
const highlightedClassName = cn(
  sharedClass,
  "min-h-24 [&_span]:text-(--shiki-light) dark:[&_span]:text-(--shiki-dark)",
);
const textareaClassName = cn(
  sharedClass,
  "absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-transparent caret-fd-foreground outline-hidden selection:bg-fd-primary/20",
);

// A highlighter that loads nothing highlights at once. Any other shows the code as text until it and the language have
// loaded, like the fallback of the source's Suspense, so the server and the hydration render the text.
const syncHighlighter =
  highlighter && typeof highlighter !== "function" && !highlighter.loadLanguage
    ? highlighter
    : undefined;
const loaded = shallowRef<{ lang: string; highlighter: Highlighter }>();
const failed = shallowRef<{ error: unknown }>();
onMounted(() => {
  if (syncHighlighter) return;
  watch(
    () => props.lang,
    (lang, _, onCleanup) => {
      let current = true;
      onCleanup(() => {
        current = false;
      });
      loadHighlighter(highlighter, lang).then(
        (instance) => {
          if (current) loaded.value = { lang, highlighter: instance };
        },
        (error: unknown) => {
          if (current) failed.value = { error };
        },
      );
    },
    { immediate: true },
  );
});

function Highlighted(): VNodeChild {
  // A failed load throws, as `use()` does in the source.
  if (failed.value) throw failed.value.error;
  const instance =
    syncHighlighter ?? (loaded.value?.lang === props.lang ? loaded.value.highlighter : undefined);
  if (!instance) return props.value;
  return toVNodes(instance.codeToHast(props.value, { lang: props.lang, structure: "inline" }));
}

function onInput(event: Event) {
  emit("update:value", (event.target as HTMLTextAreaElement).value);
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key !== "Tab" || event.shiftKey) return;
  event.preventDefault();
  // `execCommand` keeps the undo stack.
  if (!document.execCommand("insertText", false, "  ")) {
    const element = event.currentTarget as HTMLTextAreaElement;
    element.setRangeText("  ", element.selectionStart, element.selectionEnd, "end");
    emit("update:value", element.value);
  }
}
</script>

<template>
  <div :class="className">
    <div aria-hidden="true" :class="highlightedClassName"><Highlighted />{{ "\n" }}</div>
    <textarea
      :value="value"
      spellcheck="false"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      :class="textareaClassName"
      v-bind="$attrs"
      @input="onInput"
      @keydown="onKeyDown"
    />
  </div>
</template>
