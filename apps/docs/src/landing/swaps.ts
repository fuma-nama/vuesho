import { h } from "vue";
import { atHeight, planTransform } from "./camera";
import { boundsOf, round, type Box } from "./geometry";
import type { HeroIds } from "./ids";
import { findElement, type Draw, type Writer } from "./motion";
import { faceOf, keyOf, outline, SLABS, type Slab } from "./plates";
import { castersOf, filteredView, hairline, lookOf, polygon, rect, shadowsIdOf } from "./scene";
import { SCORE, sinceCue, ticks } from "./score";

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

const EMPTY: Box = { x: 0, y: 0, w: 0, h: 0 };

export function playSwaps(root: HTMLElement, write: Writer): Draw {
  const views = SWAPS.map((sw) => {
    const el = findElement(root, "data-swap", keyOf(sw.slab));
    return {
      swap: sw,
      el,
      strips: STRIPS.map((name) => ({ name, el: findElement(el, "data-strip", name) })),
    };
  });

  return ({ tau }) => {
    for (const view of views) {
      const s = sinceCue(tau, view.swap.cues, SCORE.loop.cycle);
      const isOn = s < 2 * view.swap.scan + swap.hold;
      write.style(view.el, "display", isOn ? "inline" : "none");
      if (!isOn) continue;

      for (const strip of view.strips) {
        const range = rangeOf(view.swap, s, strip.name);
        const box = range ? stripsOf(view.swap, ...range) : EMPTY;
        write.attribute(strip.el, "x", round(box.x));
        write.attribute(strip.el, "y", round(box.y));
        write.attribute(strip.el, "width", round(box.w));
        write.attribute(strip.el, "height", round(box.h));
      }
    }
  };
}

const clipOf = (slab: Slab, ids: HeroIds, name: string) => ids.of(`${keyOf(slab)}-swap-${name}`);

export function drawSwap(slab: Slab, ids: HeroIds) {
  if (!SWAPS.some((sw) => sw.slab === slab)) return undefined;

  const other = lookOf({ ...slab, isSource: !slab.isSource });
  const face = faceOf(slab);
  const box = boundsOf(face);
  const strip = (name: Strip, attrs = {}) =>
    h("clipPath", { id: clipOf(slab, ids, name) }, [
      rect({ x: 0, y: 0, w: 0, h: 0 }, { "data-strip": name, ...attrs }),
    ]);
  const view = (name: (typeof swap.band)[number]) =>
    h("g", { "clip-path": `url(#${clipOf(slab, ids, "face")})` }, [
      h("g", { "clip-path": `url(#${clipOf(slab, ids, name)})` }, [
        filteredView(slab, box, ids, ids[name]),
      ]),
    ]);

  return h("g", { "data-swap": keyOf(slab), style: "display: none" }, [
    h("g", { transform: atHeight(slab.z) }, [
      h("g", { transform: planTransform() }, [
        strip("other"),
        h("g", { "clip-path": `url(#${ids.of(`${keyOf(slab)}-clip`)})` }, [
          h("g", { "clip-path": `url(#${clipOf(slab, ids, "other")})` }, [
            polygon(outline(slab, slab.chamfer), { fill: other.ground }),
            ...other.content(),
          ]),
        ]),
      ]),
    ]),
    h("clipPath", { id: clipOf(slab, ids, "face") }, [polygon(face, {})]),
    ...swap.band.map((name) => strip(name, { transform: planTransform(slab.z) })),
    ...swap.band.map(view),
    polygon(face, hairline(slab.isSource ? "var(--source-edge)" : "var(--edge)", 1.25)),
    ...(castersOf(slab).length
      ? [h("use", { href: `#${shadowsIdOf(slab, ids)}`, transform: atHeight(slab.z) })]
      : []),
  ]);
}
