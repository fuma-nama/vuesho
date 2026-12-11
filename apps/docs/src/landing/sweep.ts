import { h } from "vue";
import type { Box } from "./geometry";
import { LUMINANCE, toneTable } from "./glitches";
import type { HeroIds } from "./ids";
import { findElement, type Draw, type Writer } from "./motion";
import { SCORE, since, ticks } from "./score";
import { SHEET } from "./sheet";

const { sweep } = SCORE.loop;
const { width, height, frame } = SHEET;
const [cx, cy] = SHEET.centre;

const scaled = (n: number) => `calc(${n} * var(--u))`;

export function drawSweepDefs(ids: HeroIds) {
  const region = {
    filterUnits: "userSpaceOnUse",
    x: 0,
    y: 0,
    width,
    height,
    "color-interpolation-filters": "sRGB",
  };
  return [
    h("filter", { id: ids.sweepLight, ...region }, [
      h("feColorMatrix", { type: "matrix", values: LUMINANCE }),
      toneTable(["paper", "mint", "green"]),
    ]),
    h("filter", { id: ids.sweepDark, ...region }, [
      h("feColorMatrix", { type: "matrix", values: LUMINANCE }),
      toneTable(["mint", "green", "ink"]),
    ]),
  ];
}

export const frameClip = (stage: Box) =>
  `inset(${[
    frame.y - stage.y,
    stage.x + stage.w - frame.x - frame.w,
    stage.y + stage.h - frame.y - frame.h,
    frame.x - stage.x,
  ]
    .map(scaled)
    .join(" ")})`;

export const armBox = (stage: Box) => ({
  top: scaled(-stage.y),
  left: scaled(-stage.x),
  width: scaled(width),
  height: scaled(height),
  transformOrigin: `${scaled(cx)} ${scaled(cy)}`,
});

function scanlines(stage: Box) {
  const { height: line, every } = sweep.scanline;
  const phase = ((-stage.y % every) + every) % every;
  const stops =
    phase + line <= every
      ? `transparent 0 ${scaled(phase)}, #000 0 ${scaled(phase + line)}, transparent 0 ${scaled(every)}`
      : `#000 0 ${scaled(phase + line - every)}, transparent 0 ${scaled(phase)}, #000 0 ${scaled(every)}`;
  return `repeating-linear-gradient(${stops})`;
}

export function sweepMask(stage: Box) {
  const at = `${((cx - stage.x) / stage.w) * 100}% ${((cy - stage.y) / stage.h) * 100}%`;
  const sector = `conic-gradient(from calc(var(--vuesho-hero-sweep) - ${sweep.sector}deg) at ${at}, #000 0 ${sweep.sector}deg, transparent 0)`;
  return { maskImage: `${scanlines(stage)}, ${sector}`, maskComposite: "intersect" };
}

const SECTORS = 360 / sweep.sector;

export function playSweep(root: HTMLElement, write: Writer): Draw {
  const turning = [findElement(root, "data-sweep"), findElement(root, "data-arm")];

  return ({ tau }) => {
    const k = ticks(since(tau, sweep.period, sweep.phase), sweep.step);
    const isOn = k < SECTORS;
    for (const el of turning) {
      write.style(el, "visibility", isOn ? "visible" : "hidden");
      if (isOn) write.style(el, "--vuesho-hero-sweep", `${(k + 1) * sweep.sector}deg`);
    }
  };
}
