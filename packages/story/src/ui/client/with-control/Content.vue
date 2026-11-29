<script setup lang="ts">
import { computed, onMounted, shallowRef, useTemplateRef } from "vue";
import { Maximize } from "../../icons";
import { cn } from "cn";
import { buttonVariants } from "vuesho/ui/components/ui/button";
import { useTranslations } from "vuesho/ui/translate";
import type { TypeNode } from "@vuesho/story/type-tree";
import { useStory } from "../../provider";
import { Controls } from "../controls";
import FramePreview from "./FramePreview.vue";
import Preview from "./Preview.vue";
import VariantSelect from "./VariantSelect.vue";

const t = useTranslations({ note: "story controls" });
const { presets, displayName, frame, preset, variant, setVariant } = useStory();
const framePreview = useTemplateRef<InstanceType<typeof FramePreview>>("framePreview");
// Fullscreen support never changes, so it is read once mounted.
const fullscreenEnabled = shallowRef(false);
onMounted(() => {
  fullscreenEnabled.value = document.fullscreenEnabled;
});
const canFullscreen = computed(() => frame.value !== undefined && fullscreenEnabled.value);
const reset = () => setVariant(variant.value);
const fullscreenClassName = cn(
  buttonVariants({ variant: "ghost", size: "icon-sm" }),
  "text-fd-muted-foreground [&_svg]:size-3.5",
);

function hasControls(node: TypeNode): boolean {
  const root = node.type === "intersection" ? node.intersection : node;
  return root.type !== "never" && (root.type !== "object" || root.properties.length > 0);
}
</script>

<template>
  <div class="not-prose overflow-hidden rounded-xl border bg-fd-card text-fd-card-foreground">
    <div
      v-if="displayName || presets.length > 1 || canFullscreen"
      class="flex h-10 items-center justify-end gap-1 ps-4 pe-1.5"
    >
      <p v-if="displayName" class="me-auto truncate text-[0.8125rem] font-medium">
        {{ displayName }}
      </p>
      <VariantSelect v-if="presets.length > 1" />
      <button
        v-if="canFullscreen"
        type="button"
        :aria-label="t('Fullscreen')"
        :title="t('Fullscreen')"
        :class="fullscreenClassName"
        @click="framePreview?.iframe?.requestFullscreen()"
      >
        <Maximize />
      </button>
    </div>
    <div class="p-1.5 not-first:pt-0">
      <FramePreview v-if="frame" ref="framePreview" v-bind="frame" />
      <Preview v-else @reset="reset" />
    </div>
    <Controls
      v-if="preset && hasControls(preset.controls)"
      :key="variant"
      :node="preset.controls"
      @reset="reset"
    />
  </div>
</template>
