import { h, type FunctionalComponent, type VNode } from "vue";
import { heightOnSheet, planTurn } from "./camera";
import { padded } from "./geometry";
import { createGlitchesPart, drawGlitchDefs, drawGlitches, GLITCHED } from "./glitches";
import type { HeroIds } from "./ids";
import { blinkIn, eased, intro, LANDING, steps, type Intro } from "./intro";
import { findElement, type Offset, type Offsets, type Pointer } from "./motion";
import { keyOf, PLATES, SLABS, SOURCES, STACK, type Lift, type Plate, type Slab } from "./plates";
import {
  bodyIdOf,
  createPinPart,
  drawGhost,
  drawLevelLine,
  drawLift,
  drawLiftDashes,
  drawPin,
  drawPlate,
  drawRing,
  drawSceneDefs,
  drawTick,
  drawTies,
  createLevelsPart,
  liftKeyOf,
  OFF_AXIS,
  paintLiftDashes,
  RING_RADIUS,
  createTiesPart,
} from "./scene";
import { landAt, SCORE, since, stepped, ticks, type Steps } from "./score";
import { drawSweepDefs } from "./sweep";
import { drawSwap, playSwap, swapSpritesOf } from "./swaps";
import {
  boxOf,
  paintRaster,
  paintTurned,
  type SceneGroup,
  type ScenePart,
  type Viewport,
} from "./viewports";

type StackLayer = { z: number; slab: Slab | Plate } | { z: number; lifted: Plate & { lift: Lift } };

const { loop } = SCORE;
const { shear, tilt, quantum, hover } = SCORE.pointer;
const { tiers } = SCORE.intro;
const RANKS = new Map(STACK.map((plate, rank) => [plate.part.name, rank]));
const LIFTED = PLATES.filter((plate): plate is Plate & { lift: Lift } => !!plate.lift);
const TIER_HOLD = Math.round(loop.tier.hold / loop.tier.frame);

const byHeight = (a: StackLayer, b: StackLayer) => a.z - b.z;

const SOURCE_LAYERS: StackLayer[] = SOURCES.map((slab) => ({ z: slab.z, slab })).sort(byHeight);

const PLATE_LAYERS: StackLayer[] = [
  ...PLATES.map((slab) => ({ z: slab.z, slab })),
  ...LIFTED.map((lifted) => ({ z: lifted.z + lifted.lift.rise, lifted })),
].sort(byHeight);

function landing(slab: Slab, extra: string[] = [], vars: Record<string, string> = {}): Intro {
  const { land } = SCORE.intro;
  const at = landAt(slab.part.name);
  return intro(
    [
      ...blinkIn({ at, frame: land.frame, pattern: land.pattern }),
      eased("translate", at, land.dur, LANDING),
      ...extra,
    ],
    { "translate-from": `0 ${slab.isSource ? land.drop : -land.drop}px`, ...vars },
  );
}

function liftLanding(plate: Plate, rise: number) {
  const { land, lift } = SCORE.intro;
  const at = landAt(plate.part.name) + land.dur + lift.after;
  return landing(plate, [steps("transform", { ...lift, at })], {
    "transform-from": `translateY(${heightOnSheet(rise)}px)`,
  });
}

const turningIn = (move: Steps, from: number) =>
  intro([steps("opacity", move), steps("transform", move)], {
    "transform-from": planTurn(from),
    "transform-to": planTurn(0),
  });

export const HeroStack: FunctionalComponent<{ ids: HeroIds }> = ({ ids }) => {
  const nodesOf = (layer: StackLayer): { body: string; nodes: VNode[] } => {
    if ("lifted" in layer) {
      const { lifted } = layer;
      const body = drawLift(lifted, lifted.lift, ids);
      const landed = liftLanding(lifted, lifted.lift.rise);
      return {
        body: String(body.props?.id),
        nodes: [h("g", { "data-lift": lifted.part.name, ...landed }, [body])],
      };
    }

    const { slab } = layer;
    const swap = drawSwap(slab, ids);
    const wrapper = h(
      "g",
      { [slab.isSource ? "data-source" : "data-plate"]: slab.part.name, ...landing(slab) },
      [drawPlate(slab, ids), ...(swap ? [swap] : [])],
    );
    return {
      body: bodyIdOf(slab, ids),
      nodes: "lift" in slab && slab.lift ? [wrapper, drawLiftDashes(slab)] : [wrapper],
    };
  };
  const sources = SOURCE_LAYERS.map(nodesOf);
  const plates = PLATE_LAYERS.map(nodesOf);
  const ring = drawRing(ids);
  const pin = drawPin(ids);
  const { ring: ringIn, pin: pinIn } = SCORE.intro;

  return [
    h("defs", [
      ...drawSceneDefs(ids),
      ...drawGlitchDefs(ids),
      ...drawSweepDefs(ids),
      h("g", { id: ids.still }, [
        h("use", { href: `#${ids.sheet}` }),
        ...[...sources.map((layer) => layer.body), ring.props?.id, pin.props?.id].map((id) =>
          h("use", { href: `#${id}` }),
        ),
        ...plates.map((layer) => h("use", { href: `#${layer.body}` })),
      ]),
    ]),
    h("g", { id: ids.scene, "data-scene": "" }, [
      h("g", { id: ids.levels }, OFF_AXIS.map(drawLevelLine)),
      h(
        "g",
        { id: ids.sources },
        sources.flatMap((layer) => layer.nodes),
      ),
      h("g", { id: ids.ring, "data-ring": "", ...turningIn(ringIn, -ringIn.slots * ringIn.slot) }, [
        ring,
      ]),
      h("g", { id: ids.pin, ...intro([steps("opacity", pinIn)]) }, [pin]),
      h("g", { id: ids.ties }, [...drawTies(), ...OFF_AXIS.map(drawTick)]),
      h(
        "g",
        { id: ids.plates },
        plates.flatMap((layer) => layer.nodes),
      ),
      h("g", { id: ids.ghosts }, SLABS.map(drawGhost)),
      h(
        "g",
        { id: ids.glitches },
        GLITCHED.map((slab) => h("g", { "data-glitches": keyOf(slab) }, drawGlitches(slab, ids))),
      ),
    ]),
  ];
};

HeroStack.props = ["ids"];

function riseOf(name: string, tau: number, pointer: Pointer) {
  const { breathe, tier } = loop;
  const ramp = Math.min(1, Math.max(0, tau / breathe.rampIn));
  const wave = Math.sin(2 * Math.PI * (tau / breathe.period - RANKS.get(name)! * breathe.lag));
  const breathing = -Math.round((breathe.amp * ramp * wave) / breathe.quantum) * breathe.quantum;

  let lifted = 0;
  if (
    tau >= tier.phase &&
    tiers[Math.floor((tau - tier.phase) / tier.every) % tiers.length].includes(name)
  ) {
    const k = ticks(since(tau, tier.every, tier.phase), tier.frame);
    const up = tier.up.length;
    lifted =
      k < up
        ? tier.up[k]
        : k < up + TIER_HOLD
          ? tier.up[up - 1]
          : (tier.down[k - up - TIER_HOLD] ?? 0);
  }

  return breathing - lifted - (pointer.over === name ? hover : 0);
}

function liftRiseOf(tau: number) {
  const { period, phase, move, hold, steps: count, rise } = loop.lift;
  const s = since(tau, period, phase);
  const raised =
    s < move
      ? stepped(s / move, count)
      : s < move + hold
        ? 1
        : s < 2 * move + hold
          ? 1 - stepped((s - move - hold) / move, count)
          : 0;
  return -raised * rise;
}

const quantize = (n: number) => Math.round(n / quantum) * quantum;

function place(offset: Offset, z: number, rise: number, pointer: Pointer) {
  const lean = shear * z;
  offset.dx = quantize(lean * pointer.lean[0]);
  offset.rise = rise;
  offset.dy = rise + quantize(lean * tilt * pointer.lean[1]);
}

export const createOffsets = (): Offsets =>
  new Map<Slab | Lift, Offset>(
    [...SLABS, ...LIFTED.map((plate) => plate.lift)].map((key) => [key, { dx: 0, dy: 0, rise: 0 }]),
  );

export function moveOffsets(offsets: Offsets, tau: number, pointer: Pointer) {
  for (const slab of SLABS) {
    const rise = riseOf(slab.part.name, tau, pointer) * (slab.isSource ? -1 : 1);
    place(offsets.get(slab)!, slab.z, rise, pointer);
  }
  for (const plate of LIFTED) {
    const rise = riseOf(plate.part.name, tau, pointer) + liftRiseOf(tau);
    place(offsets.get(plate.lift)!, plate.z + plate.lift.rise, rise, pointer);
  }
}

function createSlabsPart(group: SceneGroup, layers: StackLayer[], root: HTMLElement): ScenePart {
  const pieces = layers.map((layer) => {
    const key = "lifted" in layer ? liftKeyOf(layer.lifted) : keyOf(layer.slab);
    const element = findElement<SVGGElement>(root, "data-body", key);
    const swaps = "slab" in layer ? swapSpritesOf(root, layer.slab) : [];
    return { layer, key, sprites: [{ key, element, box: boxOf(element) }, ...swaps] };
  });

  return {
    group,
    sprites: pieces.flatMap((piece) => piece.sprites),
    at({ tau, offsets }) {
      const painters = pieces.map(({ layer, key }) => {
        if ("lifted" in layer) {
          const { dx, dy } = offsets.get(layer.lifted.lift)!;
          return (viewport: Viewport) => paintRaster(viewport, key, dx, dy);
        }

        const { slab } = layer;
        const { dx, dy } = offsets.get(slab)!;
        const swap = playSwap(slab, tau);
        return (viewport: Viewport) => {
          paintRaster(viewport, key, dx, dy);
          swap?.(viewport, dx, dy);
          if ("lift" in slab && slab.lift) paintLiftDashes(viewport, slab, offsets);
        };
      });
      return (viewport) => {
        for (const paint of painters) paint(viewport);
      };
    },
  };
}

function createRingPart(root: HTMLElement): ScenePart {
  const { every, slot } = loop.ring;
  return {
    group: "ring",
    sprites: [
      {
        key: "ring",
        element: findElement(root, "data-ring").firstElementChild!,
        box: padded(
          { x: -RING_RADIUS, y: -RING_RADIUS, w: 2 * RING_RADIUS, h: 2 * RING_RADIUS },
          4,
        ),
        inPlan: true,
      },
    ],
    at:
      ({ tau }) =>
      (viewport) =>
        paintTurned(viewport, "ring", ticks(tau, every) * slot),
  };
}

export const createScene = (root: HTMLElement): ScenePart[] => [
  createLevelsPart(),
  createSlabsPart("sources", SOURCE_LAYERS, root),
  createRingPart(root),
  createPinPart(),
  createTiesPart(),
  createSlabsPart("plates", PLATE_LAYERS, root),
  createGlitchesPart(root),
];
