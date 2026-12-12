<script lang="ts">
import type { Box } from "./geometry";
import { findElement, type Writer } from "./motion";

// Safari rebuilds a <use> whenever its element changes, which clones the scene on every frame and replays its intro: https://bugs.webkit.org/show_bug.cgi?id=97905
export function copyWindows(root: HTMLElement, write: Writer) {
  for (const use of root.querySelectorAll("[data-window] > use")) {
    const original = findElement(root, "id", use.getAttribute("href")!.slice(1));
    const copy = original.cloneNode(true) as SVGElement;
    const copies = [copy, ...copy.querySelectorAll("*")];
    [original, ...original.querySelectorAll("*")].forEach((el, i) => write.mirror(el, copies[i]));
    for (const el of copies) {
      el.removeAttribute("id");
      el.removeAttribute("data-vuesho-hero-intro");
    }
    use.replaceWith(copy);
  }
}
</script>

<script setup lang="ts">
defineProps<{ box: Box; shows: string[] }>();
</script>

<template>
  <svg data-window :viewBox="`${box.x} ${box.y} ${box.w} ${box.h}`" aria-hidden="true">
    <use v-for="id in shows" :key="id" :href="`#${id}`" />
  </svg>
</template>
