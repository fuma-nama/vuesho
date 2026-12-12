<script setup lang="ts">
import type { Box } from "./geometry";
import type { HeroIds } from "./ids";
import type { SceneGroup } from "./viewports";

defineProps<{
  box: Box;
  ids: HeroIds;
  below: string[];
  scene: SceneGroup[];
  innerClass?: string;
}>();
</script>

<template>
  <div class="relative isolate overflow-hidden" aria-hidden="true">
    <div class="relative" :class="innerClass">
      <svg :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`" class="block size-full">
        <use v-for="id in below" :key="id" :href="`#${id}`" />
        <g data-scene>
          <use v-for="group in scene" :key="group" :href="`#${ids[group]}`" />
        </g>
      </svg>
      <svg :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`" class="absolute inset-0 z-1 size-full">
        <slot />
      </svg>
    </div>
    <canvas :data-viewport="scene.join(' ')" class="viewport" />
  </div>
</template>
