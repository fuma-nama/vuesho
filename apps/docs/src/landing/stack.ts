import { h, type FunctionalComponent, type VNode } from "vue";
import { heightOnSheet, planTurn } from "./camera";
import { drawGlitchDefs, drawGlitches, GLITCHED } from "./glitches";
import type { HeroIds } from "./ids";
import { blinkIn, eased, intro, LANDING, steps, type Intro } from "./intro";
import {
  findElement,
  translate,
  type Draw,
  type Offset,
  type Offsets,
  type Pointer,
  type Writer,
} from "./motion";
import { keyOf, PLATES, SLABS, SOURCES, STACK, type Lift, type Plate, type Slab } from "./plates";
import {
  bodyIdOf,
  drawGhost,
  drawLevelLine,
  drawLift,
  drawLiftDashes,
  drawPackets,
  drawPin,
  drawPlate,
  drawRing,
  drawSceneDefs,
  drawTick,
  drawTies,
  OFF_AXIS,
} from "./scene";
import { landAt, SCORE, since, stepped, ticks, type Steps } from "./score";
import { drawSweepDefs } from "./sweep";
import { drawSwap } from "./swaps";

interface Layer {
  z: number;
  body: string;
  nodes: VNode[];
}

const { loop } = SCORE;
const { shear, tilt, quantum, hover } = SCORE.pointer;
const { tiers } = SCORE.intro;
const RANKS = new Map(STACK.map((plate, rank) => [plate.part.name, rank]));
const LIFTED = PLATES.filter((plate): plate is Plate & { lift: Lift } => !!plate.lift);
const TIER_HOLD = Math.round(loop.tier.hold / loop.tier.frame);

const byHeight = (a: Layer, b: Layer) => a.z - b.z;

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
  const wrap = (slab: Slab | Plate): Layer => {
    const swap = drawSwap(slab, ids);
    const wrapper = h(
      "g",
      { [slab.isSource ? "data-source" : "data-plate"]: slab.part.name, ...landing(slab) },
      [drawPlate(slab, ids), ...(swap ? [swap] : [])],
    );
    return {
      z: slab.z,
      body: bodyIdOf(slab, ids),
      nodes: "lift" in slab && slab.lift ? [wrapper, drawLiftDashes(slab)] : [wrapper],
    };
  };
  const lifts = LIFTED.map((plate): Layer => {
    const body = drawLift(plate, plate.lift, ids);
    return {
      z: plate.z + plate.lift.rise,
      body: String(body.props?.id),
      nodes: [
        h("g", { "data-lift": plate.part.name, ...liftLanding(plate, plate.lift.rise) }, [body]),
      ],
    };
  });
  const sources = SOURCES.map(wrap).sort(byHeight);
  const plates = [...PLATES.map(wrap), ...lifts].sort(byHeight);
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
    h("g", { id: ids.scene }, [
      h("g", { id: ids.levels }, OFF_AXIS.map(drawLevelLine)),
      h(
        "g",
        { id: ids.sources },
        sources.flatMap((layer) => layer.nodes),
      ),
      h("g", { id: ids.ring, "data-ring": "", ...turningIn(ringIn, -ringIn.slots * ringIn.slot) }, [
        ring,
      ]),
      h("g", { id: ids.pin, "data-pin": "", ...intro([steps("opacity", pinIn)]) }, [pin]),
      h("g", { id: ids.ties }, [...drawTies(), ...OFF_AXIS.map(drawTick), drawPackets()]),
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

const turnOf = (degrees: number) => (degrees ? planTurn(degrees) : "none");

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

export function playStack(root: HTMLElement, write: Writer): Draw {
  const moved = [
    ...SLABS.map((slab) => ({
      key: slab as Slab | Lift,
      el: findElement(root, slab.isSource ? "data-source" : "data-plate", slab.part.name),
    })),
    ...GLITCHED.map((slab) => ({ key: slab, el: findElement(root, "data-glitches", keyOf(slab)) })),
    ...LIFTED.map((plate) => ({
      key: plate.lift,
      el: findElement(root, "data-lift", plate.part.name),
    })),
  ];
  const ring = findElement(root, "data-ring");
  const pin = findElement(root, "data-pin");

  return ({ tau, offsets }) => {
    for (const { key, el } of moved) {
      const { dx, dy } = offsets.get(key)!;
      write.style(el, "transform", translate(dx, dy));
    }
    write.style(ring, "transform", turnOf(ticks(tau, loop.ring.every) * loop.ring.slot));
    write.style(pin, "transform", turnOf(ticks(tau, loop.pin.every) * loop.pin.step));
  };
}
