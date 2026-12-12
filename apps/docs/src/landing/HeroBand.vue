<script lang="ts">
import type { Box } from "./geometry";
import { blinkIn, hiddenDuring, intro, shownDuring, steps } from "./intro";
import { findElements, type Draw, type Writer } from "./motion";
import { hash, SCORE } from "./score";
import { SHEET } from "./sheet";

const NOTCHES = [
  { x: 912, side: "top", w: 24 },
  { x: 1272, side: "bottom", w: 48 },
];
const CROSS_GAPS = {
  top: [[348, 384]],
  bottom: [
    [60, 612],
    [804, 1212],
  ],
};
const GLYPHS: { path?: string; rects?: Box[] }[] = [
  { path: "M0 0H1V3L2 4H3L4 3V0H5V3.5L3.5 5H1.5L0 3.5Z" },
  {
    rects: [
      { x: 0, y: 0, w: 1, h: 5 },
      { x: 4, y: 0, w: 1, h: 5 },
      { x: 0, y: 4, w: 5, h: 1 },
    ],
  },
  {
    rects: [
      { x: 0, y: 0, w: 5, h: 1 },
      { x: 0, y: 0, w: 1, h: 5 },
      { x: 4, y: 0, w: 1, h: 3 },
      { x: 0, y: 2, w: 5, h: 1 },
      { x: 0, y: 4, w: 5, h: 1 },
    ],
  },
  {
    rects: [
      { x: 0, y: 0, w: 5, h: 1 },
      { x: 0, y: 0, w: 1, h: 3 },
      { x: 0, y: 2, w: 5, h: 1 },
      { x: 4, y: 2, w: 1, h: 3 },
      { x: 0, y: 4, w: 5, h: 1 },
    ],
  },
  {
    rects: [
      { x: 0, y: -3, w: 1, h: 8 },
      { x: 0, y: 0, w: 5, h: 1 },
      { x: 4, y: 0, w: 1, h: 5 },
    ],
  },
  {
    rects: [
      { x: 0, y: 0, w: 5, h: 1 },
      { x: 0, y: 4, w: 5, h: 1 },
      { x: 0, y: 0, w: 1, h: 5 },
      { x: 4, y: 0, w: 1, h: 5 },
    ],
  },
];

const { band: wipe, mark, cursor } = SCORE.intro;
const blinkOf = (order: number) =>
  intro(blinkIn({ ...mark, at: mark.at + hash(order + 7) * mark.dur }));
let order = 0;
const MODULES = GLYPHS.map(({ path, rects = [] }) => ({
  path: path && { d: path, intro: blinkOf(order++) },
  rects: rects.map((box) => ({ ...box, intro: blinkOf(order++) })),
}));

const { width, cell, radius } = SHEET;
const INTRO = {
  band: intro([steps("clip", wipe)], {
    "clip-from": "inset(-30px 100% -30px 0) fill-box",
    "clip-to": "inset(-30px 0 -30px 0) fill-box",
  }),
  slot: intro(
    [...shownDuring(wipe.at + wipe.dur / wipe.steps, wipe.at + wipe.dur), steps("translate", wipe)],
    { "translate-from": `${-cell}px 0`, "translate-to": `${width - cell}px 0` },
  ),
  cursor: intro(hiddenDuring(0, cursor.at)),
};
const [cx, cy] = SHEET.centre;
const { top, bottom } = SHEET.band;
const height = bottom - top;
const disc = { y: cy - top, r: 3 * cell };
const name = { x: 3 * cell, y: 2.5 * cell, unit: cell / 2 };
const underscore = (cx - disc.r - cell - name.x) / name.unit - 36;

const notchOf = ({ x, side, w }: (typeof NOTCHES)[number]) => ({
  x,
  y: side === "top" ? 0 : height - cell,
  w,
  shift: side === "top" ? -cell : cell,
});
const notches = NOTCHES.map(notchOf);

const shape = notches.reduce(
  (d, { x, y, w }) => `${d}M${x} ${y}h${w}v${cell}h${-w}Z`,
  `M0 0H${width}V${height}H0Z`,
);

const isInNotch = (x: number) => notches.some((notch) => x >= notch.x && x <= notch.x + notch.w);
let ticks = "";
for (let x = 0; x <= width; x += cell) if (!isInNotch(x)) ticks += `M${x} 0v8M${x} ${height}v-8`;
for (const x of [cx - radius, cx + radius]) {
  ticks += `M${x} 0v${cell - 6}M${x} ${height}v${-(cell - 6)}`;
}
for (const x of [36, width - 36]) {
  ticks += `M${x - 9} ${disc.y}h18M${x} ${disc.y - 9}v18M${x + 5} ${disc.y}A5 5 0 1 1 ${x - 5} ${disc.y}A5 5 0 1 1 ${x + 5} ${disc.y}`;
}

function rule(y: number, side: string) {
  let d = "";
  let x0 = 0;
  for (const notch of NOTCHES.filter((n) => n.side === side).sort((a, b) => a.x - b.x)) {
    d += `M${x0} ${y}H${notch.x}`;
    x0 = notch.x + notch.w;
  }
  return `${d}M${x0} ${y}H${width}`;
}
const rules = rule(8, "top") + rule(height - 8, "bottom");

let crosses = "";
for (let x = cell; x < width; x += cell) {
  for (const [y, gaps, notchY] of [
    [cell, CROSS_GAPS.top, 0],
    [height - cell, CROSS_GAPS.bottom, height - cell],
  ] as const) {
    const isFree =
      !gaps.some(([from, to]) => x >= from && x <= to) &&
      Math.hypot(x - cx, y - disc.y) > disc.r + 10 &&
      !notches.some((notch) => notch.y === notchY && x >= notch.x && x <= notch.x + notch.w);
    if (isFree) crosses += `M${x - 3} ${y}h6M${x} ${y - 3}v6`;
  }
}

export function playBand(root: HTMLElement, write: Writer): Draw {
  const { period } = SCORE.loop.cursor;
  const cursors = findElements(root, "data-cursor");

  return ({ tau }) => {
    for (const cursor of cursors) write.style(cursor, "opacity", tau % period < period / 2 ? 1 : 0);
  };
}
</script>

<script setup lang="ts">
import type { HeroIds } from "./ids";

defineProps<{ ids: HeroIds; wipes?: boolean }>();
</script>

<template>
  <g :id="ids.band" :transform="`translate(0 ${top})`" v-bind="INTRO.band">
    <mask
      :id="ids.disc"
      maskUnits="userSpaceOnUse"
      x="0"
      :y="-cell"
      :width="width"
      :height="height + 2 * cell"
    >
      <rect x="0" :y="-cell" :width="width" :height="height + 2 * cell" fill="#fff" />
      <circle data-disc :cx="cx" :cy="disc.y" :r="disc.r" fill="#000" />
    </mask>
    <path fill="var(--band)" fill-rule="evenodd" :d="shape" :mask="`url(#${ids.disc})`" />
    <rect
      v-for="notch in notches"
      :key="notch.x"
      :x="notch.x"
      :y="notch.y + notch.shift"
      :width="notch.w"
      :height="cell"
      fill="var(--band)"
    />
    <path :d="ticks + rules" stroke="var(--band-ink)" fill="none" />
    <path :d="crosses" stroke="var(--band-ink)" stroke-opacity=".55" fill="none" />
    <g
      data-name
      fill="var(--band-ink)"
      :transform="`translate(${name.x} ${name.y}) scale(${name.unit})`"
    >
      <g v-for="(glyph, i) in MODULES" :key="i" :transform="`translate(${i * 6} 0)`">
        <path v-if="glyph.path" :d="glyph.path.d" v-bind="glyph.path.intro" />
        <rect
          v-for="{ x, y, w, h, intro: blink } in glyph.rects"
          :key="`${x} ${y} ${w} ${h}`"
          :x="x"
          :y="y"
          :width="w"
          :height="h"
          v-bind="blink"
        />
      </g>
      <rect data-cursor x="36" y="4" :width="underscore" height="1" v-bind="INTRO.cursor" />
    </g>
  </g>
  <rect
    v-if="wipes"
    x="0"
    :y="top"
    :width="cell / 2"
    :height="height"
    fill="var(--band-ink)"
    visibility="hidden"
    v-bind="INTRO.slot"
  />
</template>
