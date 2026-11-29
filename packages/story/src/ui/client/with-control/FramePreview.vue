<script setup lang="ts">
import {
  computed,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch,
  type ComponentPublicInstance,
  type FunctionalComponent,
} from "vue";
import { useStory, useStoryFrame, type StoryFrameOptions } from "../../provider";

const props = withDefaults(defineProps<StoryFrameOptions>(), { width: 1280, height: 800 });
const { displayName } = useStory();
const connect = useStoryFrame();
const scale = shallowRef<number>();
const viewport = useTemplateRef<HTMLDivElement>("viewport");
const iframe = shallowRef<HTMLIFrameElement | null>(null);
defineExpose({ iframe });

onMounted(() => {
  watch(
    () => props.width,
    (width, _, onCleanup) => {
      const element = viewport.value!;
      const observer = new ResizeObserver(() => {
        scale.value = element.clientWidth / width;
      });
      // The frame shares the main thread with the page, so it loads when the page is idle.
      const idle = window.requestIdleCallback ?? window.setTimeout;
      const handle = idle(() => observer.observe(element));
      onCleanup(() => {
        (window.cancelIdleCallback ?? window.clearTimeout)(handle);
        observer.disconnect();
      });
    },
    { immediate: true },
  );
});

function setFrame(element: Element | ComponentPublicInstance | null) {
  iframe.value = element as HTMLIFrameElement | null;
  connect(element);
}

const viewportStyle = computed(() => ({ aspectRatio: `${props.width} / ${props.height}` }));
// `transform` is reset in fullscreen, unlike `scale`.
const frameStyle = computed(() => ({ transform: `scale(${scale.value})` }));
// Without `Container`, the viewport renders as it is.
const Bare: FunctionalComponent = (_, { slots }) => slots.default?.();
</script>

<template>
  <div class="overflow-hidden rounded-md border">
    <component :is="Container ?? Bare">
      <div ref="viewport" class="relative overflow-hidden bg-fd-background" :style="viewportStyle">
        <iframe
          v-if="scale !== undefined"
          :ref="setFrame"
          :src="src"
          :title="displayName"
          loading="lazy"
          :width="width"
          :height="height"
          class="absolute top-0 left-0 origin-top-left"
          :style="frameStyle"
        />
      </div>
    </component>
  </div>
</template>
