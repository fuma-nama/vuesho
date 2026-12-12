import { h } from "vue";
import { atHeight, planMatrix, planTransform } from "./camera";
import { boundsOf, padded, type Box } from "./geometry";
import type { HeroIds } from "./ids";
import { findElement } from "./motion";
import { faceOf, keyOf, outline, SLABS, type Slab } from "./plates";
import { castersOf, filteredView, hairline, lookOf, polygon, shadowsIdOf } from "./scene";
import { SCORE, sinceCue, ticks } from "./score";
import { clipToBox, paintRaster, type Sprite, type Viewport } from "./viewports";

export interface Swap {
  slab: Slab;
  count: number;
  scan: number;
  cues: number[];
}

type Strip = "other" | (typeof SCORE.loop.swap.band)[number];

const { swap } = SCORE.loop;
const STRIPS: Strip[] = ["other", ...swap.band];

export const SWAPS: Swap[] = SLABS.flatMap((slab) => {
  const cues = swap.cues.filter((cue) => cue.part === slab.part.name);
  if (!cues.length) return [];

  const { size, min, max } = swap.strip;
  const count = Math.min(max, Math.max(min, Math.round(Math.max(slab.w, slab.h) / size)));
  return [
    {
      slab,
      count,
      scan: (count + swap.band.length) * swap.frame,
      cues: cues.map((cue) => cue.at + (slab.isSource ? swap.answer : 0)),
    },
  ];
});

function stripsOf({ slab, count }: Swap, from: number, to: number): Box {
  const along = slab.w >= slab.h;
  const strip = (along ? slab.w : slab.h) / count;
  const [a, b] = [from, to].map((i) => (slab.isSource ? count - 1 - i : i));
  const start = Math.min(a, b) * strip;
  const length = (Math.abs(b - a) + 1) * strip;
  return along
    ? { x: slab.x + start, y: slab.y, w: length, h: slab.h }
    : { x: slab.x, y: slab.y + start, w: slab.w, h: length };
}

function rangeOf({ count, scan }: Swap, s: number, strip: Strip): [number, number] | undefined {
  const isBack = s >= scan + swap.hold;
  if (s >= scan && !isBack) return strip === "other" ? [0, count - 1] : undefined;

  const k = ticks(isBack ? s - scan - swap.hold : s, swap.frame);
  const scanned = strip === "other" ? undefined : k - swap.band.indexOf(strip);
  const from = scanned ?? (isBack ? k + 1 : 0);
  const to = scanned ?? (isBack ? count - 1 : k - swap.band.length);
  const first = Math.max(0, from);
  const last = Math.min(count - 1, to);
  return first <= last ? [first, last] : undefined;
}

const pieceOf = (slab: Slab, piece: string) => `swap ${keyOf(slab)} ${piece}`;

export function swapSpritesOf(root: HTMLElement, slab: Slab): Sprite[] {
  if (!SWAPS.some((sw) => sw.slab === slab)) return [];

  const pieces = findElement(root, "data-swap", keyOf(slab));
  const box = padded(boundsOf(faceOf(slab)), 2);
  return [...STRIPS, "outline"].map((piece) => ({
    key: pieceOf(slab, piece),
    element: findElement(pieces, "data-piece", piece),
    box,
  }));
}

export function playSwap(slab: Slab, tau: number) {
  const sw = SWAPS.find((candidate) => candidate.slab === slab);
  if (!sw) return undefined;

  const s = sinceCue(tau, sw.cues, SCORE.loop.cycle);
  if (s >= 2 * sw.scan + swap.hold) return undefined;

  const strips = STRIPS.flatMap((name) => {
    const range = rangeOf(sw, s, name);
    return range ? [{ name, box: stripsOf(sw, ...range) }] : [];
  });
  const [a, b, c, d, e, f] = planMatrix(slab.z);

  return (viewport: Viewport, dx: number, dy: number) => {
    for (const { name, box } of strips) {
      viewport.context.save();
      clipToBox(viewport, box, [a, b, c, d, e + dx, f + dy]);
      paintRaster(viewport, pieceOf(slab, name), dx, dy);
      viewport.context.restore();
    }
    paintRaster(viewport, pieceOf(slab, "outline"), dx, dy);
  };
}

export function drawSwap(slab: Slab, ids: HeroIds) {
  if (!SWAPS.some((sw) => sw.slab === slab)) return undefined;

  const other = lookOf({ ...slab, isSource: !slab.isSource });
  const face = faceOf(slab);
  const box = boundsOf(face);
  const faceClip = ids.of(`${keyOf(slab)}-swap-face`);
  const view = (name: (typeof swap.band)[number]) =>
    h("g", { "data-piece": name, "clip-path": `url(#${faceClip})` }, [
      filteredView(slab, box, ids, ids[name]),
    ]);

  return h("g", { "data-swap": keyOf(slab), style: "display: none" }, [
    h("clipPath", { id: faceClip }, [polygon(face, {})]),
    h("g", { "data-piece": "other", transform: atHeight(slab.z) }, [
      h("g", { transform: planTransform() }, [
        h("g", { "clip-path": `url(#${ids.of(`${keyOf(slab)}-clip`)})` }, [
          polygon(outline(slab, slab.chamfer), { fill: other.ground }),
          ...other.content(),
        ]),
      ]),
    ]),
    ...swap.band.map(view),
    h("g", { "data-piece": "outline" }, [
      polygon(face, hairline(slab.isSource ? "var(--source-edge)" : "var(--edge)", 1.25)),
      ...(castersOf(slab).length
        ? [h("use", { href: `#${shadowsIdOf(slab, ids)}`, transform: atHeight(slab.z) })]
        : []),
    ]),
  ]);
}
