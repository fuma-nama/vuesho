<script lang="ts">
import { inBox, polar, round } from "./geometry";
import { blinkOn, eased, intro, shownDuring, steppedLinear, steps } from "./intro";
import { MARK_AREAS, MARKS } from "./marks";
import { MONO } from "./scene";
import { SCORE } from "./score";
import { SHEET } from "./sheet";

const { cell, radius: r, width } = SHEET;
const { x: fx, y: fy, w: fw, h: fh } = SHEET.frame;
const [cx, cy] = SHEET.centre;
const { top: bandTop, bottom: bandBottom } = SHEET.band;
const ZONE = 4 * cell;
const isMajor = (n: number) => n % ZONE === 0;

let minorGrid = "";
let majorGrid = "";
for (let x = fx; x <= fx + fw; x += cell) {
  if (isMajor(x)) majorGrid += `M${x} ${fy}V${fy + fh}`;
  else minorGrid += `M${x} ${fy}V${fy + fh}`;
}
for (let y = fy; y <= fy + fh; y += cell) {
  if (isMajor(y)) majorGrid += `M${fx} ${y}H${fx + fw}`;
  else minorGrid += `M${fx} ${y}H${fx + fw}`;
}

const corner = (px: number, py: number, dx: number, dy: number) =>
  `M${px + dx * 12} ${py}H${px}V${py + dy * 12}`;
const corners =
  corner(fx - 8, fy - 8, 1, 1) +
  corner(fx + fw + 8, fy - 8, -1, 1) +
  corner(fx - 8, fy + fh + 8, 1, -1) +
  corner(fx + fw + 8, fy + fh + 8, -1, -1);

let frameTicks = "";
for (let x = fx + cell; x < fx + fw; x += cell) {
  const length = isMajor(x) ? 6 : 3;
  frameTicks += `M${x} ${fy}v${length}M${x} ${fy + fh}v${-length}`;
}
for (let y = fy + cell; y < fy + fh; y += cell) {
  const length = isMajor(y) ? 6 : 3;
  frameTicks += `M${fx} ${y}h${length}M${fx + fw} ${y}h${-length}`;
}

const centreMarks = [fy, fy + fh]
  .map(
    (y) =>
      `M${cx - 10} ${y}h20M${cx} ${y - 10}v20M${cx + 5} ${y}A5 5 0 1 1 ${cx - 5} ${y}A5 5 0 1 1 ${cx + 5} ${y}`,
  )
  .join("");

let axis = `M${cx} ${fy}V${fy + fh}`;
for (let y = fy + 2 * cell; y < fy + fh - cell; y += cell) {
  axis += isMajor(y) ? `M${cx - 6} ${y}h12` : `M${cx - 3} ${y}h6`;
}

let dots = "";
for (let x = fx + cell; x < fx + fw; x += cell) {
  for (let y = fy + cell; y < fy + fh; y += cell) {
    if (
      Math.hypot(x - cx, y - cy) > r + 36 &&
      (y < bandTop - 6 || y > bandBottom + 6) &&
      !MARK_AREAS.some((area) => inBox(area, [x, y]))
    ) {
      dots += `M${x - 1} ${y - 1}h2v2h-2Z`;
    }
  }
}

const RAYS = 24;
let rays = "";
for (let i = 0; i < RAYS; i++) {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / RAYS;
  const [x1, y1] = polar(cx, cy, r + 34, angle);
  const [x2, y2] = polar(cx, cy, 1200, angle);
  rays += `M${x1} ${y1}L${x2} ${y2}`;
}
const rayArea = [{ x: fx, y: fy, w: fw, h: fh }, ...MARK_AREAS]
  .map(({ x, y, w, h }) => `M${x} ${y}h${w}v${h}h${-w}Z`)
  .join("");

function scale(r1: number, r2: number, count: number, major: number, r3: number) {
  let d = "";
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (i / count) * 2 * Math.PI;
    const [x1, y1] = polar(cx, cy, r1, angle);
    const [x2, y2] = polar(cx, cy, i % major === 0 ? r3 : r2, angle);
    d += `M${x1} ${y1}L${x2} ${y2}`;
  }
  return d;
}

const degrees = scale(r, r - 5, 360, 5, r - 10);
const corona = scale(r + 6, r + 12, 144, 6, r + 30);

const INTEGRATIONS = {
  upperLeft: ["EPUB", "Graph View", "Story", "Flux", "Vue", "Vite", "Nitro"],
  upperRight: ["OpenAPI", "AsyncAPI", "GraphQL", "Python", "TypeScript", "Twoslash", "llms.txt"],
  lowerRight: [
    "Algolia",
    "Meilisearch",
    "Typesense",
    "Orama Cloud",
    "Mixedbread",
    "Feedback",
    "AI (MCP)",
  ],
  lowerLeft: ["Notion", "Sanity", "Obsidian", "Linear", "Mintlify", "Blog", "Changelog"],
};
const LIMB = { inner: r - 38, outer: r - 20, bandClearance: 15.5, axisClearance: 4, cellGap: 0.35 };

const onCircle = (radius: number, angle: number) => polar(cx, cy, radius, (angle * Math.PI) / 180);
const arc = (radius: number, from: number, to: number) => {
  const [x, y] = onCircle(radius, to);
  return `A${radius} ${radius} 0 0 ${to > from ? 1 : 0} ${x} ${y}`;
};

const { inner, outer, bandClearance, axisClearance, cellGap } = LIMB;
const middle = (inner + outer) / 2;
const quarters: [string[], number, number][] = [
  [INTEGRATIONS.upperLeft, -180 + bandClearance, -90 - axisClearance],
  [INTEGRATIONS.upperRight, -90 + axisClearance, -bandClearance],
  [INTEGRATIONS.lowerRight, 90 - axisClearance, bandClearance],
  [INTEGRATIONS.lowerLeft, 180 - bandClearance, 90 + axisClearance],
];
const LIMB_CELLS = quarters
  .flatMap(([names, from, to]) => {
    const step = (to - from) / names.length;
    const gap = cellGap * Math.sign(step);
    return names.map((name, i) => ({
      name,
      from: from + i * step + gap,
      to: from + (i + 1) * step - gap,
    }));
  })
  .map(({ name, from, to }, n) => ({
    name,
    isFilled: n % 2 === 0,
    d: `M${onCircle(outer, from).join(" ")}${arc(outer, from, to)}L${onCircle(inner, to).join(" ")}${arc(inner, to, from)}Z`,
    baseline: `M${onCircle(middle, from).join(" ")}${arc(middle, from, to)}`,
  }));

const PLANET_BEARINGS = MARKS.planets.map(
  ([x, y]) => (Math.round((Math.atan2(y - cy, x - cx) * 180) / Math.PI) + 450) % 360,
);
const BEARINGS = Array.from({ length: RAYS }, (_, i) => {
  const bearing = (i * 360) / RAYS;
  const [x, y] = onCircle(r + 46, bearing - 90);
  return { bearing, text: `${String(bearing).padStart(3, "0")}°`, x, y };
}).filter(
  ({ bearing, y }) =>
    y >= fy + 12 &&
    y <= fy + fh - 12 &&
    (y <= bandTop - 12 || y >= bandBottom + 12) &&
    !PLANET_BEARINGS.includes(bearing),
);

const zonesAlong = (from: number, to: number) => {
  const starts: number[] = [];
  for (let start = Math.ceil(from / ZONE) * ZONE; start + ZONE <= to; start += ZONE) {
    starts.push(start);
  }
  return starts;
};
const ZONES = [
  ...zonesAlong(fx, fx + fw).flatMap((x) =>
    [fy - 5, fy + fh + 9].map((y) => ({ x: x + ZONE / 2, y, text: String(x / ZONE) })),
  ),
  ...zonesAlong(fy, fy + fh).flatMap((y) =>
    [fx / 2, width - fx / 2].map((x) => ({
      x,
      y: y + ZONE / 2 + 2,
      text: String.fromCharCode(64 + y / ZONE),
    })),
  ),
];

const { origin, frame, grid, axis: axisIn, circle, sheetMarks } = SCORE.intro;
const inCells = (half: number, count: number) =>
  steppedLinear(count, (k) => (Math.ceil((half * k) / count / cell) * cell) / half);
const growing = (move: typeof grid, half: number, from: string) =>
  intro([eased("clip", move.at, move.dur, inCells(half, move.steps))], {
    "clip-from": `${from} fill-box`,
    "clip-to": "inset(0 0) fill-box",
  });

const INTRO = {
  gridAcross: growing(grid, fw / 2, "inset(0 50%)"),
  gridDown: growing(grid, fh / 2, "inset(50% 0)"),
  axis: growing(axisIn, fh / 2, "inset(50% 0)"),
  frame: intro([steps("dash", frame)]),
  marks: intro([steps("opacity", sheetMarks)]),
  circle: intro([steps("dash", circle)]),
  scales: intro(
    [steps("compass", circle)],
    {},
    `mask: conic-gradient(at ${cx}px ${cy}px, #000 calc(var(--vuesho-hero-compass) + var(--compass-drawing)), transparent 0) 0 0 / ${width}px ${SHEET.height}px no-repeat view-box no-clip`,
  ),
  origin: intro(blinkOn(origin, axisIn.at + axisIn.dur)),
  compass: intro(
    [
      ...shownDuring(circle.at + circle.dur / circle.steps, circle.at + circle.dur),
      steps("transform", circle),
    ],
    { "transform-from": "rotate(0deg)", "transform-to": "rotate(360deg)" },
    "transform-box: fill-box; transform-origin: 50% 100%",
  ),
};

const perimeter = 2 * (fw + fh);
function alongFrame(p: number) {
  let d = p * perimeter;
  for (const [x, y, dx, dy, length] of [
    [fx, fy, 1, 0, fw],
    [fx + fw, fy, 0, 1, fh],
    [fx + fw, fy + fh, -1, 0, fw],
    [fx, fy + fh, 0, -1, fh],
  ]) {
    if (d <= length) return { x: round(x + dx * d), y: round(y + dy * d) };
    d -= length;
  }
  return { x: fx, y: fy };
}

const step = frame.dur / frame.steps;
const HEADS = Array.from({ length: frame.steps - 1 }, (_, i) => {
  const k = i + 1;
  return {
    ...alongFrame(k / frame.steps),
    intro: intro(shownDuring(frame.at + k * step, frame.at + (k + 1) * step)),
  };
});
</script>

<script setup lang="ts">
import type { HeroIds } from "./ids";

defineProps<{ ids: HeroIds }>();
</script>

<template>
  <g :id="ids.sheet">
    <g :id="ids.linework">
      <g v-bind="INTRO.gridAcross">
        <g v-bind="INTRO.gridDown">
          <path :d="minorGrid" stroke="var(--primary-4)" fill="none" />
          <path :d="majorGrid" stroke="var(--primary-3)" stroke-opacity=".6" fill="none" />
          <path :d="dots" fill="var(--primary-2)" />
        </g>
      </g>
      <rect
        :x="fx"
        :y="fy"
        :width="fw"
        :height="fh"
        pathLength="1"
        fill="none"
        stroke="var(--frame)"
        v-bind="INTRO.frame"
      />
      <path :d="corners" fill="none" stroke="var(--frame)" v-bind="INTRO.marks" />
      <path :d="frameTicks" stroke="var(--frame)" fill="none" v-bind="INTRO.marks" />
      <path :d="centreMarks" fill="none" stroke="var(--frame)" v-bind="INTRO.marks" />
      <circle
        :cx="cx"
        :cy="cy"
        :r="r"
        pathLength="1"
        :transform="`rotate(-90 ${cx} ${cy})`"
        fill="var(--bg)"
        stroke="var(--primary)"
        v-bind="INTRO.circle"
      />
      <path :d="axis" stroke="var(--primary-2)" fill="none" v-bind="INTRO.axis" />
      <clipPath :id="ids.rays">
        <path clip-rule="evenodd" :d="rayArea" />
      </clipPath>
      <path
        :clip-path="`url(#${ids.rays})`"
        :d="rays"
        stroke="var(--primary-3)"
        fill="none"
        v-bind="INTRO.marks"
      />
      <g v-bind="INTRO.scales">
        <path :d="degrees" stroke="var(--primary)" fill="none" />
        <path :d="corona" stroke="var(--primary-2)" fill="none" />
        <circle
          :cx="cx"
          :cy="cy"
          :r="LIMB.inner"
          fill="none"
          stroke="var(--primary-3)"
          stroke-dasharray="2 4"
        />
        <path
          v-for="cell in LIMB_CELLS"
          :key="cell.name"
          :d="cell.d"
          v-bind="
            cell.isFilled
              ? { fill: 'var(--sheet-limb)' }
              : { fill: 'none', stroke: 'var(--primary-2)' }
          "
        />
      </g>
    </g>
    <g :font-family="MONO" font-stretch="75%" v-bind="INTRO.scales">
      <template v-for="(cell, i) in LIMB_CELLS" :key="cell.name">
        <path :id="ids.of(`limb-${i}`)" :d="cell.baseline" fill="none" />
        <text
          font-size="8"
          :fill="cell.isFilled ? 'var(--bg)' : 'var(--primary)'"
          dominant-baseline="central"
          text-anchor="middle"
        >
          <textPath :href="`#${ids.of(`limb-${i}`)}`" startOffset="50%" v-text="cell.name" />
        </text>
      </template>
      <text
        v-for="bearing in BEARINGS"
        :key="bearing.text"
        :x="bearing.x"
        :y="bearing.y + 2"
        font-size="6"
        fill="var(--primary)"
        text-anchor="middle"
        v-text="bearing.text"
      />
    </g>
  </g>
  <g
    :font-family="MONO"
    font-stretch="75%"
    font-size="6"
    fill="var(--frame)"
    text-anchor="middle"
    v-bind="INTRO.marks"
  >
    <text
      v-for="zone in ZONES"
      :key="`${zone.x} ${zone.y}`"
      :x="zone.x"
      :y="zone.y"
      v-text="zone.text"
    />
  </g>
  <g :id="ids.pen" fill="var(--band)">
    <rect
      :x="cx - 6"
      :y="cy - 6"
      width="12"
      height="12"
      visibility="hidden"
      v-bind="INTRO.origin"
    />
    <rect
      v-for="head in HEADS"
      :key="head.x + head.y"
      :x="head.x - 3"
      :y="head.y - 3"
      width="6"
      height="6"
      visibility="hidden"
      v-bind="head.intro"
    />
    <g visibility="hidden" v-bind="INTRO.compass">
      <path :d="`M${cx} ${cy}V${cy - r - 30}`" stroke="var(--band)" stroke-width="1.5" />
      <rect :x="cx - 3" :y="cy - r - 3" width="6" height="6" />
    </g>
  </g>
</template>
