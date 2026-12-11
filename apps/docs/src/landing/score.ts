import type { Box } from "./geometry";
import { PARTS } from "./parts";

type Pattern = (0 | 1)[];

export interface Steps {
  at: number;
  dur: number;
  steps: number;
}

export interface Flicker {
  at: number;
  frame: number;
  pattern: Pattern;
}

interface Tear {
  at: number;
  strip: number;
  shifts: number[];
}

type SmallEffect = "void" | "slice" | "mosaic" | "dither" | "neg";

export const TICK = 1 / 15;

export const SCORE = {
  intro: {
    origin: { at: 0, frame: 1 / 30, pattern: [1, 0, 1, 1, 0, 1] as Pattern },
    frame: { at: 0, dur: 0.4, steps: 8 },
    grid: { at: 0.05, dur: 0.5, steps: 10 },
    axis: { at: 0.15, dur: 0.35, steps: 7 },
    circle: { at: 0.3, dur: 0.5, steps: 24 },
    sheetMarks: { at: 0.5, dur: 0.18, steps: 3 },
    band: { at: 0.68, dur: 0.36, steps: 12 },
    ring: { at: 0.8, dur: 0.5, steps: 3, slots: 2, slot: 360 / 16 },
    pin: { at: 0.85, dur: 0.3, steps: 3 },
    mark: { at: 0.95, dur: 0.4, frame: 1 / 30, pattern: [1, 0, 1] as Pattern },
    h1: { at: 1.1, dur: 0.42 },
    side: { at: 1.3, dur: 0.24, steps: 3 },
    cursor: { at: 1.45 },
    tiers: [
      ["title", "shell"],
      ["playground", "code"],
      ["api", "search"],
    ],
    land: {
      at: 1.2,
      dur: 0.4,
      stagger: 0.2,
      drop: 72,
      quantum: 6,
      ghost: 0.16,
      shadow: 0.75,
      frame: 1 / 30,
      pattern: [1, 0, 1] as Pattern,
    },
    lift: { after: 0.08, dur: 0.18, steps: 3 },
    build: { at: 2.05, dur: 0.18, steps: 3 },
    glitch: {
      after: 0.3,
      answer: 0.0875,
      chain: 0.03,
      frame: 1 / 30,
      pattern: [1, 0, 1, 0, 1] as Pattern,
    },
    glyphs: { at: 2.3, stagger: 0.03, frame: 1 / 20, pattern: [1, 0, 1] as Pattern },
  },
  loop: {
    frame: 1 / 30,
    cycle: 48,
    breathe: { period: 6.4, amp: 6, quantum: 6, lag: 0.14, rampIn: 1 },
    tier: { every: 12, phase: 4.8, frame: TICK, up: [6, 12, 24], hold: 0.6, down: [12, 0, -6, 0] },
    lift: { period: 7.2, phase: 1.3, rise: 12, steps: 3, move: 0.18, hold: 2.4 },
    ring: { every: 0.25, slot: 360 / 64 },
    pin: { every: 0.5, step: -11.25 },
    packets: { frame: TICK, cell: 24, ties: 2, axis: 3, sizes: [6, 4, 2] },
    cursor: { period: 1.1 },
    signal: { step: 0.5, hold: 1, dim: 0.25 },
    tone: { every: 2.4 },
    stars: {
      periods: [5.3, 6.1, 7.3, 4.7],
      phases: [0.9, 3.4, 5.2, 2.2],
      scales: [1, 0.4, 1.3, 1],
      frame: 0.07,
    },
    pulse: { every: 12, phase: 3.6, step: 0.08, hot: 2 },
    sweep: { period: 12, phase: 0.4, sector: 12, step: TICK, scanline: { height: 3, every: 9 } },
    swap: {
      frame: TICK,
      hold: 1.2,
      answer: 0.35,
      band: ["neg", "mosaic"] as const,
      strip: { size: 32, min: 3, max: 10 },
      cues: [
        { at: 6.4, part: "api" },
        { at: 18.4, part: "search" },
        { at: 30.4, part: "playground" },
        { at: 42.4, part: "code" },
      ],
    },
    burst: {
      frame: TICK,
      echo: 12,
      frames: [
        { echoes: 1, share: 1 },
        { echoes: 2, share: 1 },
        { echoes: 2, share: 0.6 },
        { echoes: 1, share: 1 },
        { echoes: 0, share: 0.5 },
        { echoes: 0, share: 1 },
      ],
    },
    tears: {
      frame: TICK,
      strips: [
        { x: 864, y: 192, w: 336, h: 24 },
        { x: 960, y: 264, w: 336, h: 24 },
        { x: 744, y: 312, w: 336, h: 24 },
        { x: 1008, y: 336, w: 336, h: 24 },
        { x: 240, y: 600, w: 336, h: 24 },
        { x: 144, y: 696, w: 336, h: 24 },
        { x: 360, y: 744, w: 336, h: 24 },
        { x: 96, y: 792, w: 336, h: 24 },
      ] as Box[],
      cues: [
        { at: 3, strip: 1, shifts: [48, 24, 48] },
        { at: 10.6, strip: 5, shifts: [-12, -24] },
        { at: 15, strip: 6, shifts: [24, 12, 24] },
        { at: 22.6, strip: 2, shifts: [-48, -24, -48] },
        { at: 27, strip: 4, shifts: [24, 48] },
        { at: 34.6, strip: 3, shifts: [-24, -12, -24] },
        { at: 39, strip: 7, shifts: [-48, -24, -48] },
        { at: 46.6, strip: 0, shifts: [12, 24] },
      ] as Tear[],
    },
    glitch: {
      cycle: 24,
      answer: 0.35,
      chain: TICK,
      frame: TICK,
      slice: [12, -6, 12],
      blink: [0, 1, 0, 1] as Pattern,
      cues: [
        { at: 4.2, part: "code", fx: "void" },
        { at: 10, part: "search", fx: "slice" },
        { at: 11.6, part: "playground", fx: "mosaic" },
        { at: 15.4, part: "code", fx: "dither" },
        { at: 16.2, part: "api", fx: "void" },
        { at: 22, part: "search", fx: "neg" },
        { at: 23.6, part: "api", fx: "slice" },
      ] as { at: number; part: string; fx: SmallEffect }[],
    },
  },
  pointer: {
    shear: 0.036,
    tilt: 0.6,
    quantum: 6,
    ease: 0.2256,
    hover: 6,
    reach: 48,
    kick: [24, 24, 12, 0],
    rest: 0.9,
  },
};

const NAMED = [
  ...SCORE.intro.tiers.flat(),
  ...SCORE.loop.swap.cues.map((cue) => cue.part),
  ...SCORE.loop.glitch.cues.map((cue) => cue.part),
];
for (const name of NAMED) {
  if (!PARTS.some((part) => part.name === name)) {
    throw new Error(
      `The score in score.ts names the part "${name}", which parts.ts doesn't have: use one of ${PARTS.map((part) => `"${part.name}"`).join(", ")}.`,
    );
  }
}

for (const part of PARTS) {
  if (!SCORE.intro.tiers.flat().includes(part.name)) {
    throw new Error(
      `The tiers of the intro in score.ts leave out the part "${part.name}": add it to the tier it lands with.`,
    );
  }
}

for (const cue of SCORE.loop.glitch.cues) {
  const effects = PARTS.find((part) => part.name === cue.part)!.effects.map((effect) => effect.fx);
  if (!effects.includes(cue.fx)) {
    throw new Error(
      `The glitch cue at ${cue.at} s in score.ts plays the "${cue.fx}" effect of the "${cue.part}" part, which parts.ts doesn't give it: cue one of its effects, ${effects.map((fx) => `"${fx}"`).join(", ")}.`,
    );
  }
}

const tierOf = (name: string) => SCORE.intro.tiers.findIndex((tier) => tier.includes(name));

export const landAt = (name: string) => {
  const { land } = SCORE.intro;
  return land.at + tierOf(name) * land.stagger;
};

const EPSILON = 1e-6;

export const stepped = (p: number, steps: number) => Math.floor(p * steps + EPSILON) / steps;

export const ticks = (seconds: number, frame: number) => Math.floor(seconds / frame + EPSILON);

export const since = (t: number, period: number, phase: number) =>
  t < phase ? Infinity : (t - phase) % period;

export function sinceCue(t: number, cues: number[], cycle: number) {
  let best = Infinity;
  for (const at of cues) {
    const s = (((t - at) % cycle) + cycle) % cycle;
    if (t - s >= 0 && s < best) best = s;
  }
  return best;
}

export function hash(n: number) {
  n = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  n ^= n >>> 13;
  n = Math.imul(n, 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}
