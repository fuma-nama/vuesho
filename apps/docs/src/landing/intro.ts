import { SCORE, type Flicker, type Steps } from "./score";

type Vars = Record<string, string | number>;

export interface Intro {
  "data-vuesho-hero-intro": "";
  style: string;
}

const seconds = (n: number) => `${Math.round(n * 1e4) / 1e4}s`;

const percent = (p: number) => `${Math.round(p * 1e4) / 100}%`;

const fraction = (n: number) => Math.round(n * 1e4) / 1e4;

const keyframes = (name: string) => `vuesho-hero-${name}`;

function during(name: string, from: number, to: number) {
  return to > from ? [`${keyframes(name)} ${seconds(to - from)} ${seconds(from)}`] : [];
}

export const hiddenDuring = (from: number, to: number) => during("hidden", from, to);

export const shownDuring = (from: number, to: number) => during("shown", from, to);

export const steps = (name: string, { at, dur, steps: count }: Steps) =>
  `${keyframes(name)} ${seconds(dur)} steps(${count}) ${seconds(at)} backwards`;

export const eased = (name: string, at: number, dur: number, easing: string) =>
  `${keyframes(name)} ${seconds(dur)} ${easing} ${seconds(at)} backwards`;

export function blinkIn({ at, frame, pattern }: Flicker) {
  return [
    ...hiddenDuring(0, at),
    ...pattern.flatMap((on, i) => (on ? [] : hiddenDuring(at + i * frame, at + (i + 1) * frame))),
  ];
}

export function blinkOn({ at, frame, pattern }: Flicker, until: number) {
  return pattern.flatMap((on, i) => {
    if (!on) return [];
    const isLast = i === pattern.length - 1;
    return shownDuring(at + i * frame, isLast ? until : at + (i + 1) * frame);
  });
}

export function linearSteps(values: number[], times: number[]) {
  const points = [`${fraction(values[0])} 0%`];
  times.forEach((time, i) =>
    points.push(
      `${fraction(values[i])} ${percent(time)}`,
      `${fraction(values[i + 1])} ${percent(time)}`,
    ),
  );
  return `linear(${points.join(", ")}, ${fraction(values[values.length - 1])} 100%)`;
}

export function steppedLinear(count: number, valueOf: (k: number) => number) {
  const values = Array.from({ length: count + 1 }, (_, k) => valueOf(k));
  return linearSteps(
    values,
    values.slice(1).map((_, k) => (k + 1) / count),
  );
}

export function intro(animations: string[], vars: Vars = {}, style = ""): Intro {
  const declarations = [
    style,
    `--intro: ${animations.join(", ")}`,
    ...Object.entries(vars).map(([name, value]) => `--${name}: ${value}`),
  ];
  return { "data-vuesho-hero-intro": "", style: declarations.filter(Boolean).join("; ") };
}

const { land } = SCORE.intro;
const levels = land.drop / land.quantum;
const dropTimes: number[] = [];
for (let m = levels; m > 0; m--) dropTimes.push(1 - ((m - 0.5) / levels) ** (1 / 3));

export const LANDING = "var(--landing)";

export const INTRO_EASINGS = {
  "--landing": linearSteps(
    Array.from({ length: levels + 1 }, (_, k) => k / levels),
    dropTimes,
  ),
};
