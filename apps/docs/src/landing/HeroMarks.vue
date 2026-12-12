<script lang="ts">
import { CAMERA } from "./camera";
import { shownIn } from "./color-mode";
import { round, starPath, type Point } from "./geometry";
import { blinkIn, intro } from "./intro";
import { MARKS, POINTED, POINTER, TONE_SHARES, TONES } from "./marks";
import { findElements, translate, type Draw, type Writer } from "./motion";
import { MONO } from "./scene";
import { SCORE, since, TICK } from "./score";
import { SHEET } from "./sheet";

const [cx, cy] = SHEET.centre;
const { top: bandTop, bottom: bandBottom } = SHEET.band;
const { y: fy, h: fh } = SHEET.frame;

const [px, py] = MARKS.thirdAngle;
const tx = MARKS.targetX;
const [sbx, sby] = MARKS.scaleBar;
const [tbx, tby] = MARKS.toneBar;
const [sgx, sgy] = MARKS.signal;
const SIGNAL_BARS = 4;

const CODE39_BARS = [
  "10001",
  "01001",
  "11000",
  "00101",
  "10100",
  "01100",
  "00011",
  "10010",
  "01010",
  "00110",
];
const CODE39_SPACES: [string, string][] = [
  ["1234567890", "0100"],
  ["ABCDEFGHIJ", "0010"],
  ["KLMNOPQRST", "0001"],
  ["UVWXYZ-. *", "1000"],
];

function encodeCode39(text: string, x: number) {
  const bars: { x: number; w: number }[] = [];
  for (const char of text) {
    const group = CODE39_SPACES.find(([chars]) => chars.includes(char));
    if (!group) {
      throw new Error(`Code 39 has no "${char}": the barcode in HeroMarks.vue can't encode it.`);
    }
    const widths = CODE39_BARS[group[0].indexOf(char)];
    const elements = [...widths].flatMap((bar, i) => (i < 4 ? [bar, group[1][i]] : [bar]));
    elements.forEach((element, i) => {
      const w = element === "1" ? 2 : 1;
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    });
    x += 1;
  }
  return { bars, end: x };
}

const BARCODE_TEXT = "*VUESHO*";
const BARCODE = encodeCode39(BARCODE_TEXT, sbx);

const SCALE_BAR = { cells: 5, cell: 24 };
const SCALE_LENGTH = SCALE_BAR.cells * SCALE_BAR.cell;
const SCALE_TICKS = [0, SCALE_LENGTH / 2, SCALE_LENGTH];

function toRatio(n: number) {
  let d = 1;
  while (Math.abs(n * d - Math.round(n * d)) > 1e-9) d++;
  return `${Math.round(n * d)}:${d}`;
}

const CAPTION = { "font-size": 5.5, fill: "var(--primary)" };
const TONE_CAPTIONS = TONE_SHARES.light.flatMap((share, i) => {
  const x = tbx + i * 12 + 6;
  const dark = TONE_SHARES.dark[i];
  return share === dark
    ? [{ x, text: share, mode: {} }]
    : [
        { x, text: share, mode: shownIn("light") },
        { x, text: dark, mode: shownIn("dark") },
      ];
});
const SIGNAL_CAPTION = `${Math.round(1 / TICK)} HZ`;
const FIGURE_CAPTION = `FIG. 1 · SCALE ${toRatio(CAMERA.scale)}`;

const meeting = Math.sqrt(SHEET.radius ** 2 - ((bandBottom - bandTop) / 2) ** 2);
const DATUMS = [cx - meeting, cx + meeting].flatMap((x) =>
  [
    [bandTop - 3, 1],
    [bandBottom + 3, -1],
  ].map(([y, d]) => ({
    d: `M${round(x)} ${y}l-4.5 ${-8 * d}h9Z`,
    centre: [round(x), y - 4 * d] as Point,
  })),
);

const CHEVRONS = [
  [fy + 14, 1],
  [fy + fh - 14, -1],
].flatMap(([y0, d]) =>
  [0, 1, 2].map((i) => {
    const y = y0 + i * 7 * d;
    return {
      d: `M${cx - 5} ${y - 2.5 * d}L${cx} ${y + 2.5 * d}L${cx + 5} ${y - 2.5 * d}`,
      opacity: 1 - i * 0.3,
    };
  }),
);

const CENTRES: [string, Point][] = [
  ["third-angle", [px + 19, py]],
  ["target", [tx, py]],
  ["scale-bar", [sbx + 60, sby + 17.5]],
  ["tone-bar", [tbx + 39, tby + 6]],
  ["signal", [sgx + 9, sgy + 6]],
  ...DATUMS.map(({ centre }, i): [string, Point] => [`datum-${i}`, centre]),
  ["chevrons", [cx, fy + fh / 2]],
  ...MARKS.stars.map(({ at }, i): [string, Point] => [`star-${i}`, at]),
  ...MARKS.planets.map((at, i): [string, Point] => [`planet-${i}`, at]),
  ["pointer", [POINTER[0] + 5.7, POINTER[1] + 8.6]],
];
const { glyphs } = SCORE.intro;
const ORDER = CENTRES.map(([name, [x, y]]) => ({ name, d: Math.round(Math.hypot(x - cx, y - cy)) }))
  .sort((a, b) => a.d - b.d)
  .map(({ name }) => name);
const BLINKS = new Map(
  ORDER.map((name, i) => [name, intro(blinkIn({ ...glyphs, at: glyphs.at + i * glyphs.stagger }))]),
);
const blinkOf = (name: string) => BLINKS.get(name)!;

export function playMarks(root: HTMLElement, write: Writer): Draw {
  const { tone, signal, stars: twinkle } = SCORE.loop;
  const tones = TONES.map((_, i) => findElements(root, "data-tone", i));
  const signals = Array.from({ length: SIGNAL_BARS }, (_, i) =>
    findElements(root, "data-signal", i),
  );
  const stars = MARKS.stars.map(({ at }, i) => ({
    at,
    els: findElements(root, "data-mark", `star-${i}`),
  }));
  const pointers = findElements(root, "data-mark", "pointer");
  const signalCycle = SIGNAL_BARS * signal.step + signal.hold;

  return ({ tau, offsets }) => {
    const shift = Math.floor(tau / tone.every);
    tones.forEach((els, i) => {
      for (const el of els) write.attribute(el, "fill", TONES[(i + shift) % TONES.length]);
    });

    const s = tau > 0 ? tau % signalCycle : signalCycle;
    const lit = s < SIGNAL_BARS * signal.step ? Math.floor(s / signal.step) + 1 : SIGNAL_BARS;
    signals.forEach((els, i) => {
      for (const el of els) write.style(el, "opacity", i < lit ? 1 : signal.dim);
    });

    stars.forEach(({ at: [x, y], els }, i) => {
      const k = Math.floor(since(tau, twinkle.periods[i], twinkle.phases[i]) / twinkle.frame);
      const scale = twinkle.scales[k] ?? 1;
      const transform =
        scale === 1
          ? "none"
          : `translate(${x}px, ${y}px) scale(${scale}) translate(${-x}px, ${-y}px)`;
      for (const el of els) write.style(el, "transform", transform);
    });

    const { dx, dy } = offsets.get(POINTED)!;
    for (const pointer of pointers) write.style(pointer, "transform", translate(dx, dy));
  };
}
</script>

<script setup lang="ts">
import type { HeroIds } from "./ids";

defineProps<{ ids: HeroIds }>();
</script>

<template>
  <g :id="ids.marks" :font-family="MONO" font-stretch="75%">
    <g data-mark="third-angle" v-bind="blinkOf('third-angle')">
      <circle :cx="px" :cy="py" r="10" fill="none" stroke="var(--primary)" />
      <circle :cx="px" :cy="py" r="5" fill="none" stroke="var(--primary)" />
      <path
        :d="`M${px + 22} ${py - 5}L${px + 46} ${py - 10}V${py + 10}L${px + 22} ${py + 5}Z`"
        fill="none"
        stroke="var(--primary)"
      />
      <path
        :d="`M${px - 16} ${py}H${px + 54}M${px} ${py - 15}V${py + 15}`"
        fill="none"
        stroke="var(--ink)"
        stroke-width=".75"
        stroke-dasharray="6 2 1.5 2"
      />
      <text
        :x="px + 19"
        :y="py + 26"
        text-anchor="middle"
        v-bind="CAPTION"
        v-text="FIGURE_CAPTION"
      />
    </g>
    <g data-mark="target" v-bind="blinkOf('target')">
      <circle :cx="tx" :cy="py" r="9" fill="none" stroke="var(--primary)" />
      <circle :cx="tx" :cy="py" r="3.5" fill="var(--primary)" />
      <path
        :d="`M${tx - 18} ${py}H${tx + 18}M${tx} ${py - 18}V${py + 18}`"
        fill="none"
        stroke="var(--ink)"
        stroke-width=".75"
      />
    </g>
    <g data-mark="scale-bar" v-bind="blinkOf('scale-bar')">
      <rect
        v-for="i in SCALE_BAR.cells"
        :key="i"
        :x="sbx + (i - 1) * SCALE_BAR.cell"
        :y="sby + 24"
        :width="SCALE_BAR.cell"
        height="5"
        :fill="i % 2 ? 'var(--primary)' : 'none'"
        stroke="var(--primary)"
      />
      <path
        :d="`M${sbx} ${sby + 18}v17M${sbx + SCALE_LENGTH} ${sby + 18}v17M${sbx + SCALE_LENGTH / 2} ${sby + 20}v13`"
        fill="none"
        stroke="var(--primary)"
      />
      <g fill="var(--primary)">
        <rect
          v-for="bar in BARCODE.bars"
          :key="bar.x"
          :x="bar.x"
          :y="sby"
          :width="bar.w"
          height="12"
        />
      </g>
      <text :x="BARCODE.end + 5" :y="sby + 8" v-bind="CAPTION" v-text="BARCODE_TEXT" />
      <text
        v-for="tick in SCALE_TICKS"
        :key="tick"
        :x="sbx + tick"
        :y="sby + 45"
        text-anchor="middle"
        v-bind="CAPTION"
        v-text="tick"
      />
    </g>
    <g data-mark="tone-bar" v-bind="blinkOf('tone-bar')">
      <rect
        v-for="(tone, i) in TONES"
        :key="tone"
        :data-tone="i"
        :x="tbx + i * 12"
        :y="tby"
        width="12"
        height="12"
        :fill="tone"
      />
      <rect :x="tbx" :y="tby" width="60" height="12" fill="none" stroke="var(--primary)" />
      <path
        :d="`M${tbx + 66} ${tby + 6}h12M${tbx + 72} ${tby}v12`"
        fill="none"
        stroke="var(--primary)"
      />
      <text
        v-for="caption in TONE_CAPTIONS"
        :key="`${caption.x} ${caption.text}`"
        :x="caption.x"
        :y="tby + 20"
        text-anchor="middle"
        v-bind="{ ...CAPTION, ...caption.mode }"
        v-text="caption.text"
      />
    </g>
    <g data-mark="signal" v-bind="blinkOf('signal')">
      <rect
        v-for="i in SIGNAL_BARS"
        :key="i"
        :data-signal="i - 1"
        :x="sgx + (i - 1) * 5"
        :y="sgy + 12 - 3 * i"
        width="3"
        :height="3 * i"
        :fill="i < SIGNAL_BARS ? 'var(--primary)' : 'none'"
        :stroke="i < SIGNAL_BARS ? 'none' : 'var(--primary)'"
        stroke-width=".75"
      />
      <text :x="sgx - 6" :y="sgy + 12" text-anchor="end" v-bind="CAPTION" v-text="SIGNAL_CAPTION" />
    </g>
    <path
      v-for="({ d }, i) in DATUMS"
      :key="d"
      :data-mark="`datum-${i}`"
      :d="d"
      fill="var(--primary)"
      v-bind="blinkOf(`datum-${i}`)"
    />
    <g data-mark="chevrons" v-bind="blinkOf('chevrons')">
      <path
        v-for="chevron in CHEVRONS"
        :key="chevron.d"
        :d="chevron.d"
        fill="none"
        stroke="var(--primary)"
        :stroke-opacity="chevron.opacity"
      />
    </g>
    <path
      v-for="(star, i) in MARKS.stars"
      :key="i"
      :data-mark="`star-${i}`"
      :d="starPath(star.at, star.r)"
      fill="var(--primary)"
      v-bind="blinkOf(`star-${i}`)"
    />
    <g
      v-for="([x, y], i) in MARKS.planets"
      :key="x"
      :data-mark="`planet-${i}`"
      v-bind="blinkOf(`planet-${i}`)"
    >
      <circle :cx="x" :cy="y" r="5" fill="var(--bg)" />
      <circle :cx="x" :cy="y" r="3" fill="var(--primary)" />
      <ellipse
        :cx="x"
        :cy="y"
        rx="9"
        ry="2.6"
        :transform="`rotate(-22 ${x} ${y})`"
        fill="none"
        stroke="var(--primary)"
      />
    </g>
    <g data-mark="pointer" v-bind="blinkOf('pointer')">
      <path
        :transform="`translate(${POINTER[0]} ${POINTER[1]})`"
        d="M0 0V15L3.8 11.4L6.4 17.2L9 16L6.5 10.4H11.4Z"
        fill="var(--ink)"
        stroke="var(--bg)"
        stroke-width="1.25"
        stroke-linejoin="round"
      />
    </g>
  </g>
</template>
