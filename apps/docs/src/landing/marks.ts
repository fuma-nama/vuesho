import { project } from "./camera";
import { lightDark, type ColorMode } from "./color-mode";
import type { Box, Point } from "./geometry";
import { PLATES } from "./plates";

export const MARKS = {
  toneBar: [48, 90] as Point,
  signal: [1373, 90] as Point,
  scaleBar: [48, 828] as Point,
  thirdAngle: [1284, 852] as Point,
  targetX: 1380,
  stars: [
    { at: [156.5, 155], r: 8 },
    { at: [131, 322], r: 5 },
    { at: [1381, 657], r: 6 },
    { at: [1190.5, 751.5], r: 4 },
  ] as { at: Point; r: number }[],
  planets: [
    [396, 156],
    [1044, 804],
  ] as Point[],
};

export const MARK_AREAS: Box[] = [
  { x: 36, y: 84, w: 96, h: 24 },
  { x: 1356, y: 84, w: 48, h: 24 },
  { x: 36, y: 822, w: 144, h: 54 },
  { x: 1260, y: 828, w: 132, h: 48 },
];

export const TONE_SHARES: Record<ColorMode, number[]> = {
  light: [100, 55, 26, 9, 0],
  dark: [100, 55, 28, 12, 0],
};

const { light, dark } = TONE_SHARES;
const mix = (share: number) => `color-mix(in oklab, var(--primary) ${share}%, var(--bg))`;
const STEPS = light.slice(1, -1).map((share, j) => ({
  name: `--primary-${j + 2}`,
  value:
    share === dark[j + 1] ? mix(share) : lightDark({ light: mix(share), dark: mix(dark[j + 1]) }),
}));

export const TONE_PROPERTIES = Object.fromEntries(STEPS.map(({ name, value }) => [name, value]));

export const TONES = ["var(--primary)", ...STEPS.map(({ name }) => `var(${name})`), "var(--bg)"];

export const POINTED = PLATES.find((plate) => plate.pointer)!;

export const POINTER = project(...POINTED.pointer!, POINTED.z);
