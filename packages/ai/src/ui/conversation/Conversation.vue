<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowRef,
  useTemplateRef,
  type HTMLAttributes,
} from "vue";
import { useTranslations } from "vuesho/ui/translate";
import { cn } from "cn";
import { ArrowDownIcon } from "../icons";
import { ConversationKey, glide, isAtEnd, jump, stop, type Scroll } from "./context";

/**
 * Follows the answer until the reader scrolls up, asking again follows the new one.
 */
const props = defineProps<{ class?: HTMLAttributes["class"] }>();
const t = useTranslations({ note: "AI chat" });
const scrollRef = useTemplateRef<HTMLDivElement>("scroll");
const listRef = useTemplateRef<HTMLDivElement>("list");
const scroll: Scroll = { follow: true, mounted: false, lastTop: 0 };
const atEnd = shallowRef(true);
const className = computed(() => cn("relative min-h-0", props.class));
const context = {
  pin() {
    const scroller = scrollRef.value;
    if (!scroller || !scroll.mounted) return;
    scroll.follow = true;
    glide(scroller, scroll);
  },
};
provide(ConversationKey, context);

let cleanup: (() => void) | undefined;
onMounted(() => {
  const scroller = scrollRef.value;
  const list = listRef.value;
  if (!scroller || !list) return;
  const state = scroll;
  state.mounted = true;
  jump(scroller, state);

  const observer = new ResizeObserver(() => {
    if (state.follow) glide(scroller, state);
    atEnd.value = isAtEnd(scroller, state);
  });
  observer.observe(list);
  observer.observe(scroller);

  const onScroll = () => {
    const top = scroller.scrollTop;
    const scrolledByReader =
      state.ownScrollTop === undefined || Math.abs(top - state.ownScrollTop) > 1;
    if (scrolledByReader) {
      stop(state);
      if (top < state.lastTop - 1) state.follow = false;
      else if (isAtEnd(scroller, state)) state.follow = true;
    }
    state.lastTop = top;
    atEnd.value = isAtEnd(scroller, state);
  };
  scroller.addEventListener("scroll", onScroll, { passive: true });

  cleanup = () => {
    observer.disconnect();
    stop(state);
    scroller.removeEventListener("scroll", onScroll);
  };
});
onBeforeUnmount(() => cleanup?.());
</script>

<template>
  <div :class="className">
    <div
      ref="scroll"
      class="fd-scroll-container size-full overflow-y-auto overscroll-contain"
      :style="{
        maskImage:
          'linear-gradient(to bottom, transparent, white 1rem, white calc(100% - 1rem), transparent)',
      }"
    >
      <div ref="list" role="log" class="flex min-h-full flex-col gap-8 px-3 pt-2 pb-6">
        <slot />
      </div>
    </div>
    <button
      type="button"
      :aria-label="t('Scroll to latest', { note: 'aria-label' })"
      :tabindex="atEnd ? -1 : 0"
      :data-hidden="atEnd"
      class="absolute bottom-3 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full border bg-fd-popover text-fd-muted-foreground shadow-lg transition-[opacity,translate,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-fd-popover-foreground data-[hidden=true]:pointer-events-none data-[hidden=true]:translate-y-2 data-[hidden=true]:opacity-0 motion-reduce:transition-none"
      @click="context.pin"
    >
      <ArrowDownIcon class="size-4" />
    </button>
  </div>
</template>
