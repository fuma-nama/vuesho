import { h, type VNode } from "vue";
import { heightOnSheet, project, restingShift } from "./camera";
import { COLOR_MODES, lightDark, shownIn, type ColorMode } from "./color-mode";
import {
  boundsOf,
  contains,
  cornersOf,
  overlaps,
  padded,
  round,
  starPath,
  type Box,
  type Point,
} from "./geometry";
import type { HeroIds } from "./ids";
import { blinkIn, intro } from "./intro";
import { MARK_AREAS } from "./marks";
import { findElement } from "./motion";
import { faceOf, keyOf, PLATES, SLABS, sourceOf, THICKNESS, type Plate, type Slab } from "./plates";
import { drawView, filteredView, ground, rect, topIdOf } from "./scene";
import { hash, landAt, SCORE, sinceCue, ticks } from "./score";
import { INNER, mirrorOnSheet, QUARTER_CELL, SHEET, snapToGrid } from "./sheet";
import { SWAPS } from "./swaps";
import { fillBox, paintRaster, type ScenePart, type Sprite } from "./viewports";

export type Edge = "back" | "right" | "front" | "left";

export type Look =
  | { fx: "neg" | "mosaic" | "scan" | "dither" }
  | { fx: "slice"; shift: number }
  | { fx: "void"; star: number };

export type Effect =
  | {
      fx: "break";
      edge: Edge;
      span: [number, number];
      dir: Point;
      depth: number;
      inside: number;
      density: number;
      seed: number;
    }
  | { fx: "debris"; edge: Edge; t: number; dir: Point; count: number; spread: number; seed: number }
  | (Look & { at: Point; size: Point });

type Glitch = (Look | { fx: "block"; slot: number } | { fx: "cut" }) & { box: Box };

interface EffectGlitches {
  effect: number;
  mode?: ColorMode;
  glitches: Glitch[];
}

const PALETTE = {
  ink: [10, 14, 13],
  green: [9, 100, 91],
  mint: [117, 211, 198],
  paper: [244, 248, 247],
};

type PaletteColor = keyof typeof PALETTE;

const TRAIL: Record<ColorMode, PaletteColor[]> = {
  light: ["green", "green", "green", "mint", "mint", "mint"],
  dark: ["mint", "mint", "paper", "green", "green", "ink"],
};

const MOSAIC_CELL = 6;
const DITHER = "mint";
export const LUMINANCE =
  "0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0.2126 0.7152 0.0722 0 0 0 0 0 1 0";
const EDGES: Record<Edge, [number, number]> = {
  back: [0, 1],
  right: [1, 2],
  front: [3, 2],
  left: [0, 3],
};

const { cell, width, frame } = SHEET;
const HALF_CELL = cell / 2;
const [cx, cy] = SHEET.centre;
const { top: bandTop, bottom: bandBottom } = SHEET.band;
const KEEP_OUT: Box[] = [
  ...MARK_AREAS.map((area) => padded(area, cell)),
  { x: cx - 4 * cell, y: bandTop - cell, w: 8 * cell, h: bandBottom - bandTop + 2 * cell },
  { x: 0, y: bandTop, w: width, h: bandBottom - bandTop },
];
const KEEP_FACES = PLATES.flatMap((plate) =>
  plate.keep.map((box) => cornersOf(box).map(([x, y]) => project(x, y, plate.z))),
);
const FACES = PLATES.map(faceOf);
const SLAB_ON_SHEET = heightOnSheet(THICKNESS);

const fillOf = (color: PaletteColor) => `rgb(${PALETTE[color].join(" ")})`;

const isClear = (box: Box) =>
  box.x >= INNER.x &&
  box.y >= INNER.y &&
  box.x + box.w <= INNER.x + INNER.w &&
  box.y + box.h <= INNER.y + INNER.h &&
  !KEEP_OUT.some((out) => overlaps(box, out));

const isOnKeep = (box: Box) =>
  KEEP_FACES.some((face) =>
    [...cornersOf(box), [box.x + box.w / 2, box.y + box.h / 2] as Point].some((point) =>
      contains(face, point),
    ),
  );

function isOnFace(point: Point, plate: number): boolean {
  const lift = ([x, y]: Point): Point => [x, y - SLAB_ON_SHEET];
  return (
    contains(FACES[plate], point) &&
    !FACES.some(
      (face, other) =>
        PLATES[other].z > PLATES[plate].z && (contains(face, point) || contains(face, lift(point))),
    )
  );
}

const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};

function edgePoint(plate: Plate, edge: Edge, t: number): Point {
  const corners = cornersOf(plate).map(([x, y]) => project(x, y, plate.z));
  const [a, b] = EDGES[edge].map((i) => corners[i]);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function breakOff(
  index: number,
  effect: Extract<Effect, { fx: "break" }>,
  mode: ColorMode,
): Glitch[] {
  const plate = PLATES[index];
  const { edge, span, dir, depth, inside, density, seed } = effect;
  const a = edgePoint(plate, edge, span[0]);
  const b = edgePoint(plate, edge, span[1]);
  const rand = seeded(seed);
  const pick = () => Math.floor(rand() * TRAIL[mode].length);
  const out: Glitch[] = [];
  const u = HALF_CELL;
  const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(...dir);
  const [dx, dy] = [dir[0] / length, dir[1] / length];
  const det = ex * dy - ey * dx;
  const ends: Point[] = [
    a,
    b,
    [a[0] + dx * depth, a[1] + dy * depth],
    [b[0] + dx * depth, b[1] + dy * depth],
    [a[0] - dx * inside, a[1] - dy * inside],
    [b[0] - dx * inside, b[1] - dy * inside],
  ];
  const x0 = Math.floor(Math.min(...ends.map((p) => p[0])) / u) * u;
  const x1 = Math.max(...ends.map((p) => p[0]));
  const y0 = Math.floor(Math.min(...ends.map((p) => p[1])) / u) * u;
  const y1 = Math.max(...ends.map((p) => p[1]));
  const taken = new Set<string>();
  const isFree = (x: number, y: number) => !taken.has(`${x},${y}`);

  for (let y = y0; y < y1; y += u) {
    for (let x = x0; x < x1; x += u) {
      if (!isFree(x, y)) continue;

      const px = x + u / 2 - a[0];
      const py = y + u / 2 - a[1];
      const t = (px * dy - py * dx) / det;
      const d = (ex * py - ey * px) / det;
      const k = d / depth;
      if (t < -0.05 || t > 1.05) continue;

      if (d < 0) {
        const r = rand();
        const box = { x, y, w: u, h: u };
        if (
          d > -inside &&
          r < 0.85 * (1 + d / inside) ** 0.8 &&
          isOnFace([x + u / 2, y + u / 2], index)
        ) {
          out.push({ fx: r < 0.4 ? "cut" : r < 0.58 ? "neg" : "mosaic", box });
        }
        continue;
      }

      if (k >= 1 || rand() > density * (1 - k) ** 1.3) continue;

      if (k > 0.65) {
        const qx = x + (rand() < 0.5 ? 0 : u / 2);
        const qy = y + (rand() < 0.5 ? 0 : u / 2);
        out.push({ fx: "block", box: { x: qx, y: qy, w: u / 2, h: u / 2 }, slot: pick() });
        continue;
      }

      const size = k < 0.35 && rand() < 0.55 && isFree(x + u, y) && isFree(x, y + u) ? 2 * u : u;
      let run = 1;
      while (run < (size > u ? 2 : 3) && rand() < 0.4 && isFree(x + size * run, y)) run++;
      for (let j = 0; j < size; j += u) {
        for (let i = 0; i < size * run; i += u) taken.add(`${x + i},${y + j}`);
      }
      let slot = pick();
      while (TRAIL[mode][slot] === "paper" && size > u) slot = pick();
      out.push({ fx: "block", box: { x, y, w: size * run, h: size }, slot });
    }
  }
  return out.filter((glitch) => !isOnKeep(glitch.box));
}

function scatter(plate: Plate, effect: Extract<Effect, { fx: "debris" }>): Glitch[] {
  const { edge, t: at, dir, count, spread, seed } = effect;
  const [ox, oy] = edgePoint(plate, edge, at);
  const rand = seeded(seed);
  const out: Glitch[] = [];
  for (let i = 0; i < count; i++) {
    const t = rand() ** 0.7;
    const d = t * spread;
    const side = (rand() - 0.5) * spread * 0.5 * (1 - t * 0.5);
    const size = t < 0.35 && rand() < 0.5 ? QUARTER_CELL * 2 : QUARTER_CELL;
    const box = {
      x: snapToGrid(ox + dir[0] * d - dir[1] * side),
      y: snapToGrid(oy + dir[1] * d + dir[0] * side),
      w: size,
      h: size,
    };
    out.push({ fx: "block", box, slot: Math.floor(rand() * TRAIL.light.length) });
  }
  return out;
}

function place(plate: Plate, effect: Extract<Effect, { at: Point }>): Glitch {
  const { at, size, ...look } = effect;
  const [w, h] = size;
  const [x, y] = project(plate.x + at[0] * plate.w, plate.y + at[1] * plate.h, plate.z);
  const glitch = { ...look, box: { x: snapToGrid(x - w / 2), y: snapToGrid(y - h / 2), w, h } };

  for (const box of [glitch.box, mirrorOnSheet(glitch.box)]) {
    if (!isClear(box)) {
      throw new Error(
        `The ${effect.fx} effect at [${at.join(", ")}] of the "${plate.part.name}" part in parts.ts, or its answer on the source, leaves the clear area of the sheet: move it inside the margin and off the marks, the disc and the band.`,
      );
    }
  }
  return glitch;
}

function answer(glitch: Glitch, box: Box): Glitch {
  if (glitch.fx === "neg" || glitch.fx === "slice") return { fx: "mosaic", box };
  if (glitch.fx === "mosaic") return { fx: "neg", box };
  return { ...glitch, box };
}

const isSame = (a: Glitch[], b: Glitch[]) => JSON.stringify(a) === JSON.stringify(b);

function effectGlitchesOf(index: number): EffectGlitches[] {
  const plate = PLATES[index];
  return plate.part.effects.flatMap((effect, i): EffectGlitches[] => {
    if (effect.fx === "debris") return [{ effect: i, glitches: scatter(plate, effect) }];
    if (effect.fx !== "break") return [{ effect: i, glitches: [place(plate, effect)] }];

    const [light, dark] = COLOR_MODES.map((mode) => breakOff(index, effect, mode));
    if (isSame(light, dark)) return [{ effect: i, glitches: light }];
    return COLOR_MODES.map((mode, m) => ({ effect: i, mode, glitches: [light, dark][m] }));
  });
}

const GLITCHES = new Map<Slab, EffectGlitches[]>();
PLATES.forEach((plate, i) => {
  const effects = effectGlitchesOf(i);
  GLITCHES.set(
    plate,
    effects.map((effect) => ({
      ...effect,
      glitches: effect.glitches.filter((glitch) => isClear(glitch.box)),
    })),
  );
  GLITCHES.set(
    sourceOf(plate),
    effects.map((effect) => ({
      ...effect,
      glitches: effect.glitches
        .map((glitch) => answer(glitch, mirrorOnSheet(glitch.box)))
        .filter((glitch) => isClear(glitch.box)),
    })),
  );
});

const FILTERED_BOXES = [
  ...[...GLITCHES.values()]
    .flat()
    .flatMap((effect) => effect.glitches)
    .filter((glitch) => glitch.fx === "neg" || glitch.fx === "mosaic")
    .map((glitch) => glitch.box),
  ...SLABS.map((slab) => boundsOf(faceOf(slab))),
];
const FILTER_REGION = {
  filterUnits: "userSpaceOnUse",
  x: 0,
  y: 0,
  width: Math.max(...FILTERED_BOXES.map((box) => box.w)),
  height: Math.max(...FILTERED_BOXES.map((box) => box.h)),
  "color-interpolation-filters": "sRGB",
};

export function toneTable(colors: PaletteColor[]) {
  return h(
    "feComponentTransfer",
    (["feFuncR", "feFuncG", "feFuncB"] as const).map((func, channel) =>
      h(func, {
        type: "table",
        tableValues: colors.map((color) => (PALETTE[color][channel] / 255).toFixed(3)).join(" "),
      }),
    ),
  );
}

function mosaicFilter(id: string, size: number) {
  const dot = size / 2 - 1;
  return h("filter", { id, ...FILTER_REGION, primitiveUnits: "userSpaceOnUse" }, [
    h("feFlood", { x: dot, y: dot, width: 2, height: 2 }),
    h("feComposite", { x: 0, y: 0, width: size, height: size }),
    h("feTile", { result: "dots" }),
    h("feComposite", { in: "SourceGraphic", in2: "dots", operator: "in" }),
    h("feMorphology", { operator: "dilate", radius: size / 2 }),
    h("feColorMatrix", { type: "matrix", values: LUMINANCE }),
    toneTable(["ink", "green", "mint", "paper"]),
  ]);
}

export function drawGlitchDefs(ids: HeroIds): VNode[] {
  return [
    h("filter", { id: ids.neg, ...FILTER_REGION }, [
      h("feColorMatrix", { type: "matrix", values: LUMINANCE }),
      toneTable(["paper", "mint", "green"]),
    ]),
    mosaicFilter(ids.mosaic, MOSAIC_CELL),
    mosaicFilter(ids.coarse, 2 * MOSAIC_CELL),
    h("pattern", { id: ids.dither, patternUnits: "userSpaceOnUse", width: 4, height: 4 }, [
      h("rect", { width: 2, height: 2, fill: fillOf(DITHER) }),
      h("rect", { x: 2, y: 2, width: 2, height: 2, fill: fillOf(DITHER) }),
    ]),
    h("pattern", { id: ids.scan, patternUnits: "userSpaceOnUse", width: 3, height: 3 }, [
      h("rect", { width: 3, height: 1, fill: "var(--bg)", "fill-opacity": 0.8 }),
    ]),
  ];
}

function drawGlitch(glitch: Glitch, slab: Slab, ids: HeroIds): VNode {
  const { box } = glitch;
  const { x, y, w, h: height } = box;

  switch (glitch.fx) {
    case "block": {
      const [light, dark] = COLOR_MODES.map((mode) => fillOf(TRAIL[mode][glitch.slot]));
      return rect(box, { fill: lightDark({ light, dark }) });
    }
    case "cut":
      return h("svg", { x, y, width: w, height, viewBox: `0 0 ${w} ${height}` }, [
        ground(box),
        h("use", { href: `#${ids.linework}`, transform: `translate(${-x} ${-y})` }),
      ]);
    case "neg":
    case "mosaic":
      return filteredView(slab, box, ids, ids[glitch.fx]);
    case "scan":
      return drawView(slab, box, ids, (top) => [
        ground(box),
        top,
        rect({ x: 0, y: 0, w, h: height }, { fill: `url(#${ids.scan})` }),
      ]);
    case "slice": {
      const { shift: by } = glitch;
      const edge = by > 0 ? x : x + w;
      const gap = by > 0 ? x : x + w + by;
      const stretch = Math.abs(by);
      const shift = restingShift(slab.z);
      return h("g", [
        drawView(slab, { ...box, x: x + by }, ids, (top) => [ground(box), top]),
        h("svg", { x: gap, y, width: stretch, height, viewBox: `0 0 ${stretch} ${height}` }, [
          ground({ ...box, w: stretch }),
          h("use", {
            href: `#${topIdOf(slab, ids)}`,
            transform: `translate(${round(edge - gap)} ${round(shift - y)}) scale(${stretch} 1) translate(${round(-edge)} 0)`,
          }),
        ]),
      ]);
    }
    case "void": {
      const paper = fillOf("paper");
      return h(
        "g",
        [
          rect(box, { fill: "var(--void)" }),
          glitch.star > 0 &&
            h("path", { d: starPath([x + w / 2, y + height / 2], glitch.star), fill: paper }),
          ...[
            [0.2, 0.3],
            [0.75, 0.2],
            [0.6, 0.8],
            [0.15, 0.85],
          ].map(([i, j]) =>
            rect({ x: round(x + w * i), y: round(y + height * j), w: 1, h: 1 }, { fill: paper }),
          ),
        ].filter((node): node is VNode => !!node),
      );
    }
    case "dither":
      return rect(box, { fill: `url(#${ids.dither})` });
  }
}

export interface GlitchLayer extends EffectGlitches {
  key: string;
  fx: Effect["fx"];
  type: Glitch["fx"];
  isBurst: boolean;
  centre: Point;
  echoes: Point[];
}

const isBurst = (fx: Effect["fx"]) => fx === "break" || fx === "debris";

function echoesOf(slab: Slab, effect: Effect, trail: Glitch[]): Point[] {
  if (!("dir" in effect) || !trail.length) return [];

  const { echo, frames } = SCORE.loop.burst;
  const sign = slab.isSource ? -1 : 1;
  const length = Math.hypot(...effect.dir);
  const [dx, dy] = effect.dir.map((n) => (sign * n) / length);
  const inset = QUARTER_CELL;
  const echoes: Point[] = [];
  for (let n = 1; n <= Math.max(...frames.map((frame) => frame.echoes)); n++) {
    const offset: Point = [
      Math.round((dx * cell * n) / echo) * echo,
      Math.round((dy * cell * n) / echo) * echo,
    ];
    const leaves = trail.some(
      ({ box }) =>
        box.x + offset[0] < frame.x + inset ||
        box.y + offset[1] < frame.y + inset ||
        box.x + box.w + offset[0] > frame.x + frame.w - inset ||
        box.y + box.h + offset[1] > frame.y + frame.h - inset,
    );
    if (leaves) break;
    echoes.push(offset);
  }
  return echoes;
}

function layersOf(slab: Slab): GlitchLayer[] {
  return (GLITCHES.get(slab) ?? []).map((effectGlitches) => {
    const { effect: index, mode, glitches } = effectGlitches;
    const effect = slab.part.effects[index];
    const boxes = glitches.map(({ box }) => box);
    const mean = (of: (box: Box) => number) =>
      boxes.reduce((sum, box) => sum + of(box), 0) / boxes.length;
    return {
      ...effectGlitches,
      key: mode ? `${index}-${mode}` : String(index),
      fx: effect.fx,
      type: glitches[0].fx,
      isBurst: isBurst(effect.fx),
      centre: [mean((box) => box.x + box.w / 2), mean((box) => box.y + box.h / 2)],
      echoes: isBurst(effect.fx)
        ? echoesOf(
            slab,
            effect,
            glitches.filter((glitch) => glitch.fx === "block"),
          )
        : [],
    };
  });
}

const LAYERS = new Map(SLABS.map((slab) => [slab, layersOf(slab)]));

export const glitchLayersOf = (slab: Slab) => LAYERS.get(slab)!;

export const GLITCHED = SLABS.filter((slab) => glitchLayersOf(slab).length).sort(
  (a, b) => a.z - b.z,
);

function introOf(slab: Slab, effect: number) {
  const { land, glitch } = SCORE.intro;
  const answerAfter = slab.isSource ? glitch.answer : 0;
  const at = landAt(slab.part.name) + land.dur + glitch.after + answerAfter + effect * glitch.chain;
  return blinkIn({ ...glitch, at });
}

export function drawGlitches(slab: Slab, ids: HeroIds) {
  return glitchLayersOf(slab).map((layer) => {
    const { key, effect, mode, glitches } = layer;
    const draw = (glitch: Glitch) => drawGlitch(glitch, slab, ids);
    const attrs = intro(introOf(slab, effect), {}, mode ? shownIn(mode).style : "");
    if (layer.isBurst) {
      return h("g", { "data-glitch": key, ...attrs }, [
        ...glitches.filter((glitch) => glitch.fx !== "block").map(draw),
        h("g", { "data-trail": "" }, glitches.filter((glitch) => glitch.fx === "block").map(draw)),
      ]);
    }

    const alt = h(
      "g",
      { "data-alt": "", style: "display: none" },
      glitches.map((glitch) => filteredView(slab, glitch.box, ids, ids.coarse)),
    );
    return h("g", { "data-glitch": key, ...attrs }, [
      ...glitches.map(draw),
      ...(layer.type === "mosaic" ? [alt] : []),
    ]);
  });
}

const { loop } = SCORE;
const { reach, rest, kick } = SCORE.pointer;

function sweptAt(slab: Slab) {
  const { sweep } = loop;
  const face = faceOf(slab);
  const [x, y] = face.reduce(
    ([a, b], [c, d]) => [a + c / face.length, b + d / face.length],
    [0, 0],
  );
  const degrees = ((Math.atan2(y - cy, x - cx) * 180) / Math.PI + 450) % 360;
  return Math.ceil(degrees / sweep.sector) * sweep.step;
}

function cuesOf(slab: Slab, layer: GlitchLayer): number[] {
  const { sweep, swap, glitch } = loop;
  if (!layer.isBurst) {
    const answerAfter = slab.isSource ? glitch.answer : 0;
    return glitch.cues
      .filter((cue) => cue.part === slab.part.name && cue.fx === layer.fx)
      .map((cue) => cue.at + answerAfter);
  }

  const reached = sweptAt(slab) + layer.effect * glitch.chain;
  const sweeps = Array.from(
    { length: loop.cycle / sweep.period },
    (_, k) => sweep.phase + k * sweep.period + reached,
  );
  const turning = SWAPS.find((sw) => sw.slab === slab);
  const turns = turning ? turning.cues.flatMap((at) => [at, at + turning.scan + swap.hold]) : [];
  return [...sweeps, ...turns].map((at) => at % loop.cycle);
}

const kickOf = (n: number) => Math.round((hash(n) - 0.5) * 2);

function areaOf(glitch: Glitch): Box {
  if (glitch.fx !== "slice") return glitch.box;
  const { box, shift } = glitch;
  return { ...box, x: Math.min(box.x, box.x + shift), w: box.w + Math.abs(shift) };
}

function unionOf(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.w));
  const bottom = Math.max(...boxes.map((box) => box.y + box.h));
  return { x, y, w: right - x, h: bottom - y };
}

function cloneShown(el: Element, without?: string) {
  const clone = el.cloneNode(true) as Element;
  if (without) for (const child of clone.querySelectorAll(without)) child.remove();
  clone.removeAttribute("style");
  return clone;
}

export function createGlitchesPart(root: HTMLElement): ScenePart {
  const { glitch, burst } = loop;
  const layers = GLITCHED.flatMap((slab) => {
    const wrapper = findElement(root, "data-glitches", keyOf(slab));
    return glitchLayersOf(slab).map((layer) => {
      const el = findElement(wrapper, "data-glitch", layer.key);
      const ordered = layer.isBurst
        ? [
            ...layer.glitches.filter((cell) => cell.fx !== "block"),
            ...layer.glitches.filter((cell) => cell.fx === "block"),
          ]
        : layer.glitches;
      const cells = ordered.map((cell, j) => ({
        area: areaOf(cell),
        fill:
          cell.fx === "block"
            ? lightDark({
                light: fillOf(TRAIL.light[cell.slot]),
                dark: fillOf(TRAIL.dark[cell.slot]),
              })
            : undefined,
        kick: [kickOf(j * 17 + layer.effect), kickOf(j * 29 + layer.effect + 5)],
      }));
      const key = `glitch ${keyOf(slab)} ${layer.key}`;
      const hasAlt = !layer.isBurst && layer.type === "mosaic";
      return {
        slab,
        layer,
        key,
        el,
        cells,
        alt: hasAlt ? `${key} coarse` : undefined,
        cues: cuesOf(slab, layer),
        kicked: -Infinity,
      };
    });
  });

  const sprites = layers.flatMap(({ layer, key, el, cells, alt }): Sprite[] => {
    const areas = cells.filter((cell) => !cell.fill).map((cell) => cell.area);
    if (!areas.length) return [];
    const box = padded(unionOf(areas), 2);
    const { mode } = layer;
    return [
      { key, element: cloneShown(el, "[data-trail], [data-alt]"), box, mode },
      ...(alt ? [{ key: alt, element: cloneShown(findElement(el, "data-alt")), box, mode }] : []),
    ];
  });

  return {
    group: "glitches",
    sprites,
    at({ tau, pointer, offsets }) {
      const states = layers.map((entry) => {
        const { layer } = entry;
        let isOn = true;
        let shift = 0;
        let isCoarse = false;
        let echoes = 0;
        let share = 1;
        let seed = 0;
        if (layer.isBurst) {
          const s = sinceCue(tau, entry.cues, loop.cycle);
          const k = ticks(s, burst.frame);
          if (k < burst.frames.length) {
            ({ echoes, share } = burst.frames[k]);
            seed = k * 7 + Math.round((tau - s) / burst.frame) * 131 + layer.effect;
          }
        } else {
          const k = ticks(sinceCue(tau, entry.cues, glitch.cycle), glitch.frame);
          if (k < glitch.blink.length) {
            if (layer.type === "slice") shift = glitch.slice[k] ?? 0;
            else if (layer.type === "mosaic") isCoarse = true;
            else isOn = glitch.blink[k] === 1;
          }
        }

        const { dx, dy } = offsets.get(entry.slab)!;
        const { at } = pointer;
        const isNear =
          !!at && Math.hypot(layer.centre[0] + dx - at[0], layer.centre[1] + dy - at[1]) < reach;
        if (isNear && tau - entry.kicked > rest) entry.kicked = tau;
        const sinceKick = ticks(tau - entry.kicked, burst.frame);
        const push = sinceKick >= 0 ? (kick[sinceKick] ?? 0) : 0;
        const shown = entry.cells.map((cell, j) => ({
          ...cell,
          dx: dx + shift + push * cell.kick[0],
          dy: dy + push * cell.kick[1],
          isShown: share === 1 || hash(j * 31 + seed) < share,
        }));
        return { ...entry, isOn, isCoarse, echoes, shown, at: [dx + shift, dy] as Point };
      });

      return (viewport) => {
        for (const state of states) {
          const { layer, key, alt, isOn, isCoarse, echoes, shown, at } = state;
          if (!isOn || (layer.mode && layer.mode !== viewport.mode)) continue;

          if (alt && isCoarse) {
            paintRaster(viewport, alt, ...at);
            continue;
          }
          for (const cell of shown) {
            if (!cell.isShown) continue;
            if (cell.fill) fillBox(viewport, cell.area, cell.fill, [cell.dx, cell.dy]);
            else paintRaster(viewport, key, cell.dx, cell.dy, cell.area);
          }
          for (const [ox, oy] of layer.echoes.slice(0, echoes)) {
            for (const cell of shown) {
              if (cell.fill && cell.isShown) {
                fillBox(viewport, cell.area, cell.fill, [cell.dx + ox, cell.dy + oy]);
              }
            }
          }
        }
      };
    },
  };
}
