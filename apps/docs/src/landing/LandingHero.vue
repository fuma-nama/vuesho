<script setup lang="ts">
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/martian-mono/wdth.css";
import { Check, Copy } from "@lucide/vue";
import { onBeforeUnmount, ref, useId, useTemplateRef } from "vue";
import { Link, md } from "vuesho/client";
import { COPY } from "./copy";
import { eased, hiddenDuring, intro, INTRO_EASINGS, linearSteps, steps } from "./intro";
import HeroBand from "./HeroBand.vue";
import HeroMarks from "./HeroMarks.vue";
import HeroSheet from "./HeroSheet.vue";
import { createIds } from "./ids";
import { TONE_PROPERTIES } from "./marks";
import PictureWindow from "./PictureWindow.vue";
import { SCORE } from "./score";
import { SHEET } from "./sheet";
import { HeroStack } from "./stack";
import { armBox, frameClip, sweepMask } from "./sweep";
import { HeroTear } from "./tears";
import { useHeroMotion } from "./useHeroMotion";
import type { SceneGroup } from "./viewports";

interface Line {
  x: number;
  baseline: number;
  size: number;
  leading: number;
}

defineOptions({
  markdown: () => md`
## ${md.escape(COPY.title)}

[${COPY.start.text}](${COPY.start.href})
${md.fence(COPY.create, "sh")}
  `,
});

const TOP_CROP = 56;
const TITLE_EDGES = [
  0.8385, 1.5839, 2.3542, 2.6479, 3.4026, 4.1734, 4.9339, 5.6339, 5.9276, 6.3995, 6.8542, 7.6208,
  8.7771, 9.5474, 10.6047, 11.3755, 11.8453, 12.5339, 12.8276, 13.2896, 14.0604, 14.5099, 14.8036,
  15.6427, 16.3875, 17.1578, 17.4974,
];
const BAND_EDGE = 18;
const ARCHIVO = { ascent: 0.878, descent: 0.21 };
const NAME_ROW = { x: 60, y: 396, w: 744, h: 168 };
const TITLE: Line = { x: 72, baseline: 552, size: 30, leading: 30 };
const LEDE = { x: 816, baseline: 456, size: 18, leading: 24, measure: 552 };
const ACTIONS = { x: 816, top: 516 };

if (TITLE_EDGES.length !== COPY.title.length) {
  throw new Error(
    `TITLE_EDGES in LandingHero.vue has ${TITLE_EDGES.length} letter edges for a title of ${COPY.title.length} letters: measure the title again and update them.`,
  );
}

const ids = createIds(useId());
const { width, height, band, radius } = SHEET;
const [cx, cy] = SHEET.centre;
const stage = { x: 0, y: TOP_CROP, w: width, h: height - TOP_CROP };
const viewBox = `${stage.x} ${stage.y} ${stage.w} ${stage.h}`;
const lowerWindow = {
  x: 0,
  y: band.bottom - BAND_EDGE,
  w: width,
  h: height - band.bottom + BAND_EDGE,
};
// Safari re-clones a <use> whenever its target changes, so the windows render their own band and marks, which move every tick: https://bugs.webkit.org/show_bug.cgi?id=97905
const nameRowIds = createIds(useId());
const lowerWindowIds = createIds(useId());
const below = [ids.sheet, ids.pen];
const pictureScene: SceneGroup[] = [
  "levels",
  "sources",
  "ring",
  "pin",
  "ties",
  "plates",
  "glitches",
];
const nameRowScene: SceneGroup[] = ["ring", "pin", "ties"];
const lowerWindowScene: SceneGroup[] = [
  "levels",
  "sources",
  "ring",
  "pin",
  "ties",
  "ghosts",
  "glitches",
];

const { h1, side } = SCORE.intro;
const fullWidth = TITLE_EDGES[TITLE_EDGES.length - 1];
const typing = linearSteps(
  [0, ...TITLE_EDGES.map((edge) => edge / fullWidth)],
  TITLE_EDGES.map((_, i) => (i + 1) / TITLE_EDGES.length),
);
const INTRO = {
  title: intro([eased("clip", h1.at, h1.dur, typing)], {
    "clip-from": "inset(-20px 100% -20px -20px)",
    "clip-to": `inset(-20px calc(100% - ${fullWidth}em) -20px -20px)`,
    "intro-narrow": steps("opacity", { ...h1, steps: side.steps }),
  }),
  side: intro([...hiddenDuring(0, side.at + side.dur / side.steps), steps("opacity", side)]),
};

const root = useTemplateRef<HTMLElement>("root");
const picture = useTemplateRef<HTMLElement>("picture");
useHeroMotion({ root, picture, stage });

const COPIED_FOR = 1500;
const isCopied = ref(false);
let copiedTimeout: ReturnType<typeof setTimeout> | undefined;

async function copyCommand() {
  await navigator.clipboard.writeText(COPY.create);
  isCopied.value = true;
  clearTimeout(copiedTimeout);
  copiedTimeout = setTimeout(() => (isCopied.value = false), COPIED_FOR);
}

onBeforeUnmount(() => clearTimeout(copiedTimeout));

const placeAt = (x: number, top: number) => ({ "--x": x, "--y": top - TOP_CROP });

const placeLine = ({ x, baseline, size, leading }: Line) => ({
  ...placeAt(x, baseline - leading / 2 - ((ARCHIVO.ascent - ARCHIVO.descent) / 2) * size),
  "--size": size,
  "--leading": leading,
});
</script>

<template>
  <section
    ref="root"
    class="vuesho-hero @container overflow-x-clip bg-(--bg) text-(--ink) antialiased"
    :style="{
      '--width': width,
      '--stage': stage.h,
      '--upper': band.top + BAND_EDGE - TOP_CROP,
      '--lower': lowerWindow.h,
      '--hatch': `url(#${ids.hatch})`,
      '--sweep-light': `url(#${ids.sweepLight})`,
      '--sweep-dark': `url(#${ids.sweepDark})`,
      ...TONE_PROPERTIES,
      ...INTRO_EASINGS,
    }"
  >
    <div class="relative flex flex-col xl:block xl:h-[calc(var(--stage)*var(--u))]">
      <div
        class="relative isolate h-[calc(var(--upper)*var(--u))] overflow-hidden xl:absolute xl:inset-0 xl:h-auto"
      >
        <div
          ref="picture"
          class="picture relative h-[calc(var(--stage)*var(--u))]"
          aria-hidden="true"
        >
          <svg :viewBox="viewBox" class="layer">
            <HeroSheet :ids="ids" />
            <HeroStack :ids="ids" />
          </svg>
          <div
            data-sweep
            class="layer sweep z-1"
            :style="{ clipPath: frameClip(stage), ...sweepMask(stage) }"
          >
            <svg :viewBox="viewBox" class="layer">
              <g style="filter: var(--sweep-filter)">
                <rect
                  :x="stage.x"
                  :y="stage.y"
                  :width="stage.w"
                  :height="stage.h"
                  fill="var(--bg)"
                />
                <use :href="`#${ids.still}`" />
              </g>
            </svg>
          </div>
          <div class="layer sweep z-1" :style="{ clipPath: frameClip(stage) }">
            <svg
              data-arm
              :viewBox="`0 0 ${width} ${height}`"
              class="layer arm"
              :style="armBox(stage)"
              fill="var(--band)"
            >
              <path :d="`M${cx} ${cy}V${cy - 1100}`" stroke="var(--band)" stroke-width="2" />
              <rect :x="cx - 6" :y="cy - radius - 6" width="12" height="12" />
              <rect :x="cx - 3" :y="cy - radius - 54" width="6" height="6" />
              <rect :x="cx - 3" :y="cy - radius + 42" width="6" height="6" />
            </svg>
          </div>
          <svg :viewBox="viewBox" class="layer z-1">
            <HeroBand :ids="ids" wipes />
            <HeroMarks :ids="ids" />
            <HeroTear :ids="ids" />
          </svg>
        </div>
        <canvas :data-viewport="pictureScene.join(' ')" class="viewport" aria-hidden="true" />
      </div>

      <div class="bg-(--band) px-6 pt-2 pb-10 text-(--band-ink) xl:contents">
        <PictureWindow
          :box="NAME_ROW"
          :ids="ids"
          :below="below"
          :scene="nameRowScene"
          :style="{ maxWidth: `${NAME_ROW.w}px` }"
          class="w-full xl:hidden"
        >
          <HeroBand :ids="nameRowIds" />
        </PictureWindow>
        <h1
          class="title placed mt-4 text-[1.75rem] leading-[1.1] font-extrabold font-stretch-125% tracking-[-0.01em] text-balance xl:mt-0 xl:text-[calc(var(--size)*var(--u))] xl:leading-[calc(var(--leading)*var(--u))] xl:whitespace-nowrap"
          :style="placeLine(TITLE)"
          v-bind="INTRO.title"
        >
          {{ COPY.title }}
        </h1>
        <p
          class="placed mt-4 max-w-[34rem] text-[calc(var(--size)*var(--type))] leading-7 xl:mt-0 xl:w-[calc(var(--measure)*var(--u))] xl:max-w-none xl:leading-[calc(var(--leading)*var(--u))]"
          :style="{ ...placeLine(LEDE), '--measure': LEDE.measure }"
          v-bind="INTRO.side"
        >
          {{ COPY.lede }}
        </p>
        <div
          class="placed mt-6 flex flex-wrap gap-[calc(8*var(--type))] xl:mt-0"
          :style="placeAt(ACTIONS.x, ACTIONS.top)"
          v-bind="INTRO.side"
        >
          <Link
            :href="COPY.start.href"
            class="primary inline-flex h-[calc(36*var(--type))] items-center gap-[calc(10*var(--type))] px-[calc(16*var(--type))] text-[calc(13*var(--type))] leading-[normal] font-bold font-stretch-[112.5%] text-(--primary)"
          >
            {{ COPY.start.text }} <span aria-hidden="true">→</span>
          </Link>
          <div class="inline-flex h-[calc(36*var(--type))] border border-(--band-ink)">
            <code
              class="inline-flex items-center px-[calc(12*var(--type))] font-['Martian_Mono_Variable'] text-[calc(11*var(--type))] leading-[normal] font-medium font-stretch-[87.5%]"
            >
              {{ COPY.create }}
            </code>
            <button
              type="button"
              aria-label="Copy command"
              class="copy grid w-[calc(36*var(--type)-1px)] cursor-pointer place-items-center border-l border-(--band-ink)"
              @click="copyCommand"
            >
              <Check v-if="isCopied" class="size-[calc(14*var(--type))]" aria-hidden="true" />
              <Copy v-else class="size-[calc(14*var(--type))]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <PictureWindow
        :box="lowerWindow"
        :ids="ids"
        :below="below"
        :scene="lowerWindowScene"
        inner-class="lower h-full"
        class="h-[calc(var(--lower)*var(--u))] xl:hidden"
      >
        <HeroBand :ids="lowerWindowIds" />
        <HeroMarks :ids="lowerWindowIds" />
      </PictureWindow>
    </div>
  </section>
</template>

<style>
.vuesho-hero {
  --sweep-filter: var(--sweep-light);
  --in-light: inline;
  --in-dark: none;
  --shadow: var(--hatch);
  --u: max(0.5px, 100cqw / var(--width));
  --type: 1px;
  --bg: var(--color-fd-background);
  --ink: var(--color-fd-foreground);
  --primary: var(--color-fd-primary);
  --deep: oklch(24% 0.032 184);
  --source: color-mix(in oklab, var(--primary) 14%, var(--bg));
  --source-ink: var(--primary);
  --limb: var(--deep);
  --limb-ink: var(--bg);
  --sheet-limb: var(--primary);
  --edge: var(--primary);
  --source-edge: color-mix(in oklab, var(--primary) 62%, var(--bg));
  --side: color-mix(in oklab, var(--primary) 58%, var(--bg));
  --side-end: color-mix(in oklab, var(--primary) 82%, var(--bg));
  --source-side: color-mix(in oklab, var(--primary) 44%, var(--bg));
  --source-side-end: color-mix(in oklab, var(--primary) 64%, var(--bg));
  --rim: oklch(100% 0 0 / 0.9);
  --shade: oklch(24% 0.032 184 / 0.1);
  --band: var(--primary);
  --band-ink: var(--bg);
  --frame: color-mix(in oklab, var(--ink) 34%, transparent);
  --void: var(--primary);
  font-family: "Archivo Variable", sans-serif;
}

.dark .vuesho-hero {
  --sweep-filter: var(--sweep-dark);
  --in-light: none;
  --in-dark: inline;
  --shadow: var(--shade);
  --source: var(--deep);
  --source-ink: color-mix(in oklab, var(--primary) 78%, var(--deep));
  --limb: color-mix(in oklab, var(--primary) 70%, var(--bg));
  --sheet-limb: var(--limb);
  --source-edge: var(--primary-2);
  --side: color-mix(in oklab, var(--primary) 62%, var(--bg));
  --side-end: color-mix(in oklab, var(--primary) 40%, var(--bg));
  --source-side: color-mix(in oklab, var(--primary) 30%, var(--bg));
  --source-side-end: color-mix(in oklab, var(--primary) 18%, var(--bg));
  --rim: oklch(100% 0 0 / 0.14);
  --shade: oklch(0% 0 0 / 0.42);
  --frame: color-mix(in oklab, var(--ink) 40%, transparent);
  --void: rgb(3 5 5);
}

.vuesho-hero .picture {
  width: calc(var(--width) * var(--u));
  margin-inline-start: calc(50% - var(--width) * var(--u) / 2);
}

.vuesho-hero .layer {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

.vuesho-hero .sweep {
  visibility: hidden;
  mask-repeat: no-repeat;
}

.vuesho-hero .sweep > svg {
  will-change: transform;
}

.vuesho-hero .arm {
  rotate: var(--vuesho-hero-sweep);
}

.vuesho-hero .lower {
  width: calc(var(--width) * var(--u));
  margin-inline-start: calc(50% - var(--width) * var(--u) / 2);
}

.vuesho-hero .viewport {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  visibility: hidden;
  pointer-events: none;
}

@media (prefers-reduced-motion: no-preference) and (width < 80rem) {
  .vuesho-hero .title {
    animation: var(--intro-narrow);
  }
}

.vuesho-hero .primary {
  background: linear-gradient(-45deg, transparent calc(9 * var(--type) / sqrt(2)), var(--bg) 0);
}

.vuesho-hero .copy:hover {
  background: var(--band-ink);
  color: var(--band);
}

.vuesho-hero .primary:focus-visible,
.vuesho-hero .copy:focus-visible {
  outline: 2px solid var(--band-ink);
  outline-offset: 3px;
}

@media (min-width: 80rem) {
  .vuesho-hero {
    --type: var(--u);
  }

  .vuesho-hero .placed {
    position: absolute;
    left: calc(var(--x) * var(--u));
    top: calc(var(--y) * var(--u));
  }
}

@property --vuesho-hero-compass {
  syntax: "<angle>";
  inherits: false;
  initial-value: 0deg;
}

@property --vuesho-hero-sweep {
  syntax: "<angle> | none";
  inherits: false;
  initial-value: none;
}

@media (prefers-reduced-motion: no-preference) {
  [data-vuesho-hero-intro] {
    animation: var(--intro);
  }
}

@keyframes vuesho-hero-hidden {
  from,
  to {
    visibility: hidden;
  }
}

@keyframes vuesho-hero-shown {
  from,
  to {
    visibility: visible;
  }
}

@keyframes vuesho-hero-opacity {
  from {
    opacity: 0;
  }

  to {
    opacity: 1;
  }
}

@keyframes vuesho-hero-translate {
  from {
    translate: var(--translate-from);
  }

  to {
    translate: var(--translate-to, none);
  }
}

@keyframes vuesho-hero-transform {
  from {
    transform: var(--transform-from);
  }

  to {
    transform: var(--transform-to, none);
  }
}

@keyframes vuesho-hero-clip {
  from {
    clip-path: var(--clip-from);
  }

  to {
    clip-path: var(--clip-to);
  }
}

@keyframes vuesho-hero-dash {
  from {
    stroke-dasharray: 1;
    stroke-dashoffset: 1;
  }

  to {
    stroke-dasharray: 1;
    stroke-dashoffset: 0;
  }
}

@keyframes vuesho-hero-path {
  from {
    d: var(--path-from);
  }
}

/* The scales' mask uses --compass-drawing, which only this animation sets, so it computes to none outside it: https://drafts.csswg.org/css-variables/#invalid-at-computed-value-time */
@keyframes vuesho-hero-compass {
  from {
    --vuesho-hero-compass: 0deg;
    --compass-drawing: 0deg;
  }

  to {
    --vuesho-hero-compass: 360deg;
    --compass-drawing: 0deg;
  }
}
</style>
