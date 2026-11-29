<script lang="ts">
// A card for each color preset of `vuesho/style`, with its colors in light and dark mode. The colors are read from the
// presets' stylesheets, so the cards follow the presets of `vuesho`.
import defaults from "vuesho/css/lib/default-colors.css?raw";
import aspen from "vuesho/css/aspen.css?raw";
import black from "vuesho/css/black.css?raw";
import catppuccin from "vuesho/css/catppuccin.css?raw";
import dusk from "vuesho/css/dusk.css?raw";
import emerald from "vuesho/css/emerald.css?raw";
import neutral from "vuesho/css/neutral.css?raw";
import ocean from "vuesho/css/ocean.css?raw";
import purple from "vuesho/css/purple.css?raw";
import ruby from "vuesho/css/ruby.css?raw";
import shadcn from "vuesho/css/shadcn.css?raw";
import solar from "vuesho/css/solar.css?raw";
import vitepress from "vuesho/css/vitepress.css?raw";

const stylesheets = {
  neutral,
  black,
  vitepress,
  dusk,
  catppuccin,
  ocean,
  purple,
  solar,
  emerald,
  ruby,
  aspen,
  shadcn,
};
</script>

<script setup lang="ts">
import { md } from "vuesho/client";

type Colors = Record<string, string>;
interface Modes {
  light: Colors;
  dark: Colors;
}

// In the Markdown of the page, the presets are the lines that import them.
defineOptions({
  markdown: () =>
    md.fence(
      Object.keys(stylesheets)
        .map((name) => `@import "vuesho/style/${name}.css";`)
        .join("\n"),
      "css",
    ),
});

// The `--color-fd-*` variables of a stylesheet: those of `@theme` and `:root` are the light mode, and those of `.dark`
// the dark mode. A rule for one element, like `#nd-sidebar`, is left out.
function colorsOf(css: string, base?: Modes): Modes {
  const modes: Modes = { light: { ...base?.light }, dark: { ...base?.dark } };
  const source = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selector = "", body = ""] of source.matchAll(/([^{};]*)\{([^{}]*)\}/g)) {
    const names = selector.trim().split(/\s*,\s*/);
    const targets: Colors[] = [];
    if (names.some((name) => name.startsWith("@theme") || name === ":root"))
      targets.push(modes.light);
    if (names.includes(".dark")) targets.push(modes.dark);
    for (const [, name = "", value = ""] of body.matchAll(/--color-fd-([\w-]+):\s*([^;]+);/g)) {
      for (const target of targets) target[name] = value.trim();
    }
  }
  return modes;
}

const labels: Record<string, string> = { vitepress: "VitePress", shadcn: "shadcn/ui" };
const base = colorsOf(defaults);
const presets = Object.entries(stylesheets).map(([name, css]) => {
  const modes = colorsOf(css, base);
  return {
    name,
    label: labels[name] ?? name[0]!.toUpperCase() + name.slice(1),
    // The shadcn preset reads the variables of the site's shadcn/ui theme, so it has no colors of its own.
    modes: Object.values(modes.light).some((value) => value.includes("var(")) ? undefined : modes,
  };
});

const styleOf = (colors: Colors) => ({
  "--s-bg": colors.background,
  "--s-fg": colors.foreground,
  "--s-muted": colors["muted-foreground"],
  "--s-primary": colors.primary,
  "--s-card": colors.card,
  "--s-secondary": colors.secondary,
  "--s-border": colors.border,
});

const listClass =
  "not-prose my-6 grid list-none grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))] gap-3 p-0";
const cardClass = "flex flex-col overflow-hidden rounded-xl border bg-fd-card";
const halfClass = "flex min-w-0 flex-col gap-2.5 bg-(--s-bg) p-3 not-first:border-s";
const swatchClass = "block h-4.5 rounded-sm";
const swatchEdge = "shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--s-fg)_14%,transparent)]";
const pathClass =
  "block truncate border-0 bg-transparent p-0 font-mono text-xs leading-[1.4] text-fd-muted-foreground";
</script>

<template>
  <ul :class="listClass">
    <li v-for="preset in presets" :key="preset.name" :class="cardClass">
      <div v-if="preset.modes" class="grid grid-cols-2 border-b" aria-hidden="true">
        <div
          v-for="mode in ['light', 'dark'] as const"
          :key="mode"
          :class="halfClass"
          :style="styleOf(preset.modes[mode])"
        >
          <div class="flex items-baseline justify-between gap-1">
            <span class="text-[0.9375rem] leading-none font-semibold text-(--s-fg)">Aa</span>
            <span class="text-xs leading-none text-(--s-muted)">{{
              mode === "light" ? "Light" : "Dark"
            }}</span>
          </div>
          <div class="grid grid-cols-4 gap-1">
            <span :class="[swatchClass, swatchEdge, 'bg-(--s-card)']" />
            <span :class="[swatchClass, swatchEdge, 'bg-(--s-secondary)']" />
            <span :class="[swatchClass, 'bg-(--s-fg)']" />
            <span :class="[swatchClass, 'bg-(--s-primary)']" />
          </div>
        </div>
      </div>
      <div
        v-else
        class="flex min-h-18 items-center justify-center border-b bg-fd-background px-4 py-3 text-center text-xs text-fd-muted-foreground"
        aria-hidden="true"
      >
        <span>Inherits your shadcn/ui variables</span>
      </div>

      <div class="flex flex-col gap-1 px-3 pt-2.5 pb-3">
        <div class="flex items-center gap-2">
          <p class="m-0 flex items-center gap-1.5 text-sm font-medium text-fd-foreground">
            {{ preset.label }}
            <span
              v-if="preset.name === 'neutral'"
              class="text-xs font-normal text-fd-muted-foreground"
            >
              Default
            </span>
          </p>
        </div>
        <code :class="pathClass">vuesho/style/{{ preset.name }}.css</code>
      </div>
    </li>
  </ul>
</template>
