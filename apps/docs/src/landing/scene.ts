import { h, type VNode } from "vue";
import {
  atHeight,
  CAMERA,
  circleOnSheet,
  heightOnSheet,
  planLength,
  planTransform,
  pointsToViewer,
  project,
  restingShift,
} from "./camera";
import { COLOR_MODES, lightDark, shownIn } from "./color-mode";
import { cornersOf, pathOf, polar, round, roundInPlan, type Box, type Point } from "./geometry";
import type { HeroIds } from "./ids";
import { blinkOn, hiddenDuring, intro, steps } from "./intro";
import { findElement, type Draw, type Offset, type Writer } from "./motion";
import { captureMode, GROUNDS } from "./parts";
import {
  faceOf,
  keyOf,
  outline,
  PLATES,
  SLABS,
  sourceOf,
  STACK,
  THICKNESS,
  type Lift,
  type Plate,
  type Slab,
} from "./plates";
import { landAt, SCORE, since, ticks } from "./score";
import { SHEET } from "./sheet";

type Attrs = Record<string, string | number>;

type Children = (VNode | VNode[] | false | undefined)[];

interface Look {
  ground: string;
  content: () => VNode[];
  rule?: boolean;
}

const RIM_INSET = 2.5;
const SHADOW_FALL = 0.2;
export const MONO = "'Martian Mono Variable', monospace";
const SOURCE_TYPE = { size: 13, lineHeight: 19, advance: 8.45 };
const RING_PAGES = [
  "getting-started",
  "markdown",
  "routing",
  "navigation",
  "layouts",
  "styling",
  "theme",
  "plugins",
  "search",
  "i18n",
  "seo",
  "ai",
  "api-docs",
  "config",
  "cli",
  "deploying",
];
const [ax, ay] = CAMERA.origin;
const [cx, cy] = SHEET.centre;

export const rect = ({ x, y, w, h: height }: Box, attrs: Attrs = {}) =>
  h("rect", {
    x: roundInPlan(x),
    y: roundInPlan(y),
    width: roundInPlan(w),
    height: roundInPlan(height),
    ...attrs,
  });

export const hairline = (color = "var(--primary-2)", width = 1): Attrs => ({
  fill: "none",
  stroke: color,
  "stroke-width": width,
});

const compact = (children: Children) => children.flat().filter((child): child is VNode => !!child);

const onSheet = (points: Point[], z = 0) => points.map(([x, y]) => project(x, y, z));

export const polygon = (points: Point[], attrs: Attrs) =>
  h("path", { d: pathOf(points), ...attrs });

const polyline = (points: Point[], attrs: Attrs) =>
  h("path", { d: `M${points.map((point) => point.join(" ")).join("L")}`, ...attrs });

const segments = (pairs: [Point, Point][], attrs: Attrs) =>
  h("path", {
    d: pairs.map(([a, b]) => `M${project(...a).join(" ")}L${project(...b).join(" ")}`).join(""),
    ...attrs,
  });

const originCircle = (r: number, attrs: Attrs) =>
  h("ellipse", { cx, cy, ...circleOnSheet(r), ...attrs });

function slabSides(points: Point[], front: string, end = front): VNode[] {
  return points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length];
    const normal: Point = [b[1] - a[1], a[0] - b[0]];
    if (!pointsToViewer(normal)) return [];

    const quad: Point[] = [
      project(a[0], a[1]),
      project(b[0], b[1]),
      project(b[0], b[1], -THICKNESS),
      project(a[0], a[1], -THICKNESS),
    ];
    return [polygon(quad, { fill: normal[1] > Math.abs(normal[0]) ? front : end })];
  });
}

function fitSource(text: string, w: number, h: number): string[] {
  const max = Math.floor(w / SOURCE_TYPE.advance);
  const rows = Math.floor((h - 4) / SOURCE_TYPE.lineHeight) + 1;
  return text
    .split("\n")
    .slice(0, rows)
    .map((line) => {
      if (line.length <= max) return line;
      const cut = line.lastIndexOf(" ", max);
      return cut > line.search(/\S/) ? line.slice(0, cut) : "";
    });
}

function printSource(x: number, y: number, lines: string[]) {
  return h(
    "text",
    {
      "font-family": MONO,
      "font-size": SOURCE_TYPE.size,
      "font-stretch": "87.5%",
      fill: "var(--source-ink)",
    },
    lines.map((line, i) =>
      h(
        "tspan",
        { x: roundInPlan(x), y: roundInPlan(y + i * SOURCE_TYPE.lineHeight) },
        line.replace(/^ +/, (indent) => " ".repeat(indent.length)),
      ),
    ),
  );
}

const clipTo = (box: Box, id: string, children: VNode[]) => [
  h("clipPath", { id }, [rect(box)]),
  h("g", { "clip-path": `url(#${id})` }, children),
];

export function lookOf(slab: Slab): Look {
  const { part } = slab;
  if (slab.isSource) {
    const { x = 14, y = 26, text, rule } = part.source;
    return {
      ground: "var(--source)",
      content: () => [
        printSource(slab.x + x, slab.y + y, fitSource(text, slab.w - x - 10, slab.h - y)),
      ],
      rule,
    };
  }

  const ground = GROUNDS[part.ground];
  return {
    ground: lightDark({
      light: ground[captureMode(part, "light")],
      dark: ground[captureMode(part, "dark")],
    }),
    content: () =>
      COLOR_MODES.map((mode) =>
        h("image", {
          href: part.crops[captureMode(part, mode)],
          x: roundInPlan(slab.x),
          y: roundInPlan(slab.y),
          width: roundInPlan(slab.w),
          height: roundInPlan(slab.h),
          preserveAspectRatio: "none",
          ...shownIn(mode),
        }),
      ),
  };
}

export const topIdOf = (slab: Slab, ids: HeroIds) => ids.of(`${keyOf(slab)}-top`);

export function drawView(slab: Slab, box: Box, ids: HeroIds, children: (top: VNode) => VNode[]) {
  const { x, y, w, h: height } = box;
  const top = h("use", {
    href: `#${topIdOf(slab, ids)}`,
    transform: `translate(${round(-x)} ${round(restingShift(slab.z) - y)})`,
  });
  return h("svg", { x, y, width: w, height, viewBox: `0 0 ${w} ${height}` }, children(top));
}

export const ground = ({ w, h: height }: Box) =>
  rect({ x: 0, y: 0, w, h: height }, { fill: "var(--bg)" });

export const filteredView = (slab: Slab, box: Box, ids: HeroIds, filter: string) =>
  drawView(slab, box, ids, (top) => [h("g", { filter: `url(#${filter})` }, [ground(box), top])]);

export const bodyIdOf = (slab: Slab, ids: HeroIds) => ids.of(`${keyOf(slab)}-body`);

export const shadowsIdOf = (slab: Slab, ids: HeroIds) => ids.of(`${keyOf(slab)}-shadows`);

function bodyOf(slab: Slab, look: Look, ids: HeroIds) {
  return [
    polygon(outline(slab, slab.chamfer), { fill: look.ground }),
    h("g", { "clip-path": `url(#${ids.of(`${keyOf(slab)}-clip`)})` }, look.content()),
  ];
}

export const castersOf = (lower: Slab) =>
  SLABS.filter((upper) => Math.sign(upper.z) === Math.sign(lower.z) && upper.z > lower.z + 1);

function drawShadows(lower: Slab, points: Point[], ids: HeroIds) {
  const { land } = SCORE.intro;
  const casters = castersOf(lower);
  if (!casters.length) return undefined;

  const clip = ids.of(`${keyOf(lower)}-shade`);
  return h("g", { id: shadowsIdOf(lower, ids), transform: planTransform() }, [
    h("clipPath", { id: clip }, [h("path", { d: pathOf(points) })]),
    h(
      "g",
      { "clip-path": `url(#${clip})`, fill: "var(--shadow)" },
      casters.map((upper) => {
        const fall = round(SHADOW_FALL * (upper.z - lower.z));
        return h("path", {
          "data-cast": keyOf(upper),
          d: pathOf(outline(upper, upper.chamfer)),
          transform: `translate(${fall} ${-fall})`,
          ...intro(hiddenDuring(0, landAt(upper.part.name) + land.dur * land.shadow)),
        });
      }),
    ),
  ]);
}

function drawDimension(slab: Slab) {
  const x0 = slab.isSource ? slab.x + slab.w : slab.x;
  return [
    segments(
      [
        [
          [x0, ay],
          [ax, ay],
        ],
        [
          [x0, ay - 9],
          [x0, ay + 9],
        ],
        [
          [ax, ay - 9],
          [ax, ay + 9],
        ],
      ],
      hairline("var(--primary)"),
    ),
    originCircle(13, { ...hairline("var(--primary)"), fill: "var(--bg)" }),
    originCircle(4, { fill: "var(--primary)" }),
  ];
}

function drawLiftWalls(lift: Box, edge: string) {
  const corners = cornersOf(lift);
  return [
    ...slabSides([corners[0], corners[3], corners[2], corners[1]], "var(--source-side)"),
    polygon(onSheet(corners), hairline(edge)),
  ];
}

export function drawPlate(slab: Slab | Plate, ids: HeroIds) {
  const { part, chamfer, tab, isSource } = slab;
  const lift = "lift" in slab ? slab.lift : undefined;
  const key = keyOf(slab);
  const look = lookOf(slab);
  const points = outline(slab, chamfer);
  const edge = isSource ? "var(--source-edge)" : "var(--edge)";
  const side = isSource ? "var(--source-side)" : "var(--side)";
  const sideEnd = isSource ? "var(--source-side-end)" : "var(--side-end)";
  const mask = ids.of(`${key}-mask`);
  const inset = (n: number): Box => ({
    x: slab.x + n,
    y: slab.y + n,
    w: slab.w - 2 * n,
    h: slab.h - 2 * n,
  });
  const [backLeft, , frontRight, frontLeft] = cornersOf(inset(RIM_INSET));

  const top = h(
    "g",
    { id: topIdOf(slab, ids), "data-top": "" },
    compact([
      tab && [
        h("g", { transform: planTransform() }, [rect(tab, { fill: look.ground })]),
        polygon(onSheet(cornersOf(tab)), hairline(edge)),
      ],
      h(
        "g",
        { transform: planTransform() },
        compact([
          h("clipPath", { id: ids.of(`${key}-clip`) }, [h("path", { d: pathOf(points) })]),
          lift &&
            h(
              "mask",
              {
                id: mask,
                maskUnits: "userSpaceOnUse",
                x: roundInPlan(slab.x),
                y: roundInPlan(slab.y),
                width: roundInPlan(slab.w),
                height: roundInPlan(slab.h),
              },
              [rect(slab, { fill: "#fff" }), rect(lift, { fill: "#000" })],
            ),
          h("g", lift ? { mask: `url(#${mask})` } : {}, bodyOf(slab, look, ids)),
        ]),
      ),
      look.rule &&
        polygon(
          onSheet(outline(inset(8), chamfer && { ...chamfer, r: chamfer.r - 4 })),
          hairline("var(--primary-3)"),
        ),
      polyline(onSheet([backLeft, frontLeft, frontRight]), hairline("var(--rim)")),
      polygon(onSheet(points), hairline(edge, 1.25)),
      drawShadows(slab, points, ids),
    ]),
  );

  return h(
    "g",
    { id: bodyIdOf(slab, ids), transform: atHeight(slab.z) },
    compact([
      tab && slabSides(cornersOf(tab), side),
      slabSides(points, side, sideEnd),
      polygon(onSheet(points, -THICKNESS), { ...hairline(edge), "stroke-opacity": 0.5 }),
      lift &&
        h(
          "g",
          { transform: planTransform(-THICKNESS) },
          clipTo(lift, ids.of(`${key}-pocket`), [
            rect(lift, { fill: "var(--source)" }),
            printSource(lift.x + 8, lift.y + 24, [lift.pocket]),
          ]),
        ),
      top,
      lift && drawLiftWalls(lift, edge),
      part.meetsAxis && drawDimension(slab),
    ]),
  );
}

export function drawLift(plate: Plate, lift: Lift, ids: HeroIds) {
  return h(
    "g",
    { id: ids.of(`${keyOf(plate)}-lift-body`), transform: atHeight(plate.z + lift.rise) },
    [
      ...slabSides(cornersOf(lift), "var(--side)"),
      h(
        "g",
        { transform: planTransform() },
        clipTo(lift, ids.of(`${keyOf(plate)}-lift`), bodyOf(plate, lookOf(plate), ids)),
      ),
      polygon(onSheet(cornersOf(lift)), hairline("var(--edge)", 1.25)),
    ],
  );
}

const { packets: PACKETS, pulse: PULSE } = SCORE.loop;

const TIES = PLATES.filter((plate) => plate.part.tied).map((plate, i) => {
  const source = sourceOf(plate);
  return {
    plate,
    source,
    onPlate: project(plate.x, plate.y + plate.h, plate.z - THICKNESS),
    onSource: project(source.x + source.w, source.y, source.z + THICKNESS),
    seed: i * 5,
  };
});

export const OFF_AXIS = PLATES.filter((plate) => !plate.part.meetsAxis).flatMap((plate) => [
  plate,
  sourceOf(plate),
]);

const PULSE_RANKS = new Map(
  STACK.filter((plate) => !plate.part.meetsAxis).map((plate, rank) => [plate.part, rank]),
);

const nearestCornerOf = (slab: Slab) =>
  cornersOf(slab).reduce((a, b) =>
    Math.hypot(b[0] - ax, b[1] - ay) < Math.hypot(a[0] - ax, a[1] - ay) ? b : a,
  );

const LEVELS = new Map(
  OFF_AXIS.map((slab) => [
    slab,
    {
      onAxis: project(ax, ay, slab.z),
      corner: project(...nearestCornerOf(slab), slab.z),
      rank: PULSE_RANKS.get(slab.part)!,
    },
  ]),
);

const LIFTED = PLATES.filter((plate): plate is Plate & { lift: Lift } => !!plate.lift).map(
  (plate) => {
    const { lift } = plate;
    const corners = cornersOf(lift);
    return {
      plate,
      lift,
      dashes: [corners[3], corners[1], corners[2]].map((corner) => ({
        low: project(...corner, plate.z),
        high: project(...corner, plate.z + lift.rise - THICKNESS),
      })),
    };
  },
);

const AXIS_RUN: [Point, Point] = [
  [cx, SHEET.frame.y + SHEET.frame.h],
  [cx, SHEET.frame.y],
];

const moved = ([x, y]: Point, { dx, dy }: Offset): Point => [round(x + dx), round(y + dy)];

const NOT_MOVED: Offset = { dx: 0, dy: 0, rise: 0 };

function levelLineOf(slab: Slab, offset = NOT_MOVED): string {
  const { onAxis, corner } = LEVELS.get(slab)!;
  const [x, y] = moved(corner, offset);
  return `M${onAxis[0]} ${round(onAxis[1] + offset.rise)}L${x} ${y}`;
}

const BUILD = steps("opacity", SCORE.intro.build);

export const drawLevelLine = (slab: Slab) =>
  h("path", {
    d: levelLineOf(slab),
    "data-level": keyOf(slab),
    ...hairline("var(--primary-2)"),
    "stroke-dasharray": "1 3",
    ...intro([BUILD]),
  });

function tickLookOf(isHot: boolean) {
  const reach = isHot ? 12 : 7;
  return { d: `M${-reach} 0H${reach}`, r: isHot ? 3.5 : 2, width: isHot ? 1.5 : 1 };
}

const TICK_LOOKS = { rest: tickLookOf(false), hot: tickLookOf(true) };

export function drawTick(slab: Slab) {
  const [x, y] = LEVELS.get(slab)!.onAxis;
  const { d, r, width } = TICK_LOOKS.rest;
  return h("g", { "data-tick": keyOf(slab), ...intro([BUILD]) }, [
    h("g", { transform: `translate(${x} ${y})` }, [
      h("path", { d, "data-tick-line": "", ...hairline("var(--primary)", width) }),
      h("circle", { r, "data-tick-dot": "", fill: "var(--primary)" }),
    ]),
  ]);
}

function liftDashesOf(
  dashes: (typeof LIFTED)[number]["dashes"],
  plate = NOT_MOVED,
  lift = NOT_MOVED,
) {
  return dashes
    .map(({ low, high }) => `M${moved(low, plate).join(" ")}L${moved(high, lift).join(" ")}`)
    .join("");
}

export function drawLiftDashes(plate: Plate) {
  const { lift, dashes } = LIFTED.find((lifted) => lifted.plate === plate)!;
  const { land, lift: rising } = SCORE.intro;
  const landed = landAt(plate.part.name) + land.dur;
  const lowered = { ...NOT_MOVED, dy: heightOnSheet(lift.rise) };
  return h("path", {
    d: liftDashesOf(dashes),
    "data-dashes": keyOf(plate),
    ...hairline("var(--primary-2)"),
    "stroke-dasharray": "2 3",
    ...intro(
      [...hiddenDuring(0, landed), steps("path", { ...rising, at: landed + rising.after })],
      { "path-from": `path("${liftDashesOf(dashes, NOT_MOVED, lowered)}")` },
    ),
  });
}

export function drawGhost(slab: Slab) {
  const { land } = SCORE.intro;
  const at = landAt(slab.part.name);
  return h("path", {
    d: pathOf(faceOf(slab)),
    ...hairline("var(--primary)"),
    "stroke-dasharray": "4 4",
    visibility: "hidden",
    ...intro(blinkOn({ ...land, at: at - land.ghost }, at + land.dur * land.shadow)),
  });
}

export const drawTies = () =>
  TIES.map(({ plate, onPlate, onSource }) =>
    polyline([onPlate, onSource], {
      "data-tie": plate.part.name,
      ...hairline("var(--primary-2)"),
      "stroke-dasharray": "1 4",
      ...intro([BUILD]),
    }),
  );

export const drawPackets = () =>
  h("g", { fill: "var(--primary)" }, [
    ...TIES.map(({ plate }) => h("path", { "data-run": plate.part.name })),
    h("path", { "data-run": "axis" }),
  ]);

function runOf([x0, y0]: Point, [x1, y1]: Point, count: number, seed: number, step: number) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / PACKETS.cell));
  const span = n + PACKETS.sizes.length;
  let d = "";
  for (let j = 0; j < count; j++) {
    const head = (step + seed + Math.floor((j * span) / count)) % span;
    PACKETS.sizes.forEach((size, back) => {
      const i = head - back;
      if (i < 0 || i > n) return;
      const x = round(x0 + ((x1 - x0) * i) / n - size / 2);
      const y = round(y0 + ((y1 - y0) * i) / n - size / 2);
      d += `M${x} ${y}h${size}v${size}h${-size}Z`;
    });
  }
  return d;
}

export function playConstruction(root: HTMLElement, write: Writer): Draw {
  const ties = TIES.map((tie) => ({
    ...tie,
    el: findElement(root, "data-tie", tie.plate.part.name),
    run: findElement(root, "data-run", tie.plate.part.name),
  }));
  const axisRun = findElement(root, "data-run", "axis");
  const levels = OFF_AXIS.map((slab) => {
    const tick = findElement(root, "data-tick", keyOf(slab));
    return {
      slab,
      ...LEVELS.get(slab)!,
      line: findElement(root, "data-level", keyOf(slab)),
      tick,
      tickLine: findElement(tick, "data-tick-line"),
      tickDot: findElement(tick, "data-tick-dot"),
    };
  });
  const lifted = LIFTED.map((lifting) => ({
    ...lifting,
    el: findElement(root, "data-dashes", keyOf(lifting.plate)),
  }));

  return ({ tau, offsets }) => {
    const step = tau > 0 ? ticks(tau, PACKETS.frame) : -1;
    for (const { plate, source, onPlate, onSource, seed, el, run } of ties) {
      const a = moved(onPlate, offsets.get(plate)!);
      const b = moved(onSource, offsets.get(source)!);
      write.attribute(el, "d", `M${a.join(" ")}L${b.join(" ")}`);
      write.attribute(run, "d", step < 0 ? "" : runOf(b, a, PACKETS.ties, seed, step));
    }
    write.attribute(axisRun, "d", step < 0 ? "" : runOf(...AXIS_RUN, PACKETS.axis, 0, step));

    const pulsing = since(tau, PULSE.every, PULSE.phase);
    for (const { slab, rank, line, tick, tickLine, tickDot } of levels) {
      const offset = offsets.get(slab)!;
      const isHot = pulsing >= rank * PULSE.step && pulsing < (rank + PULSE.hot) * PULSE.step;
      const look = isHot ? TICK_LOOKS.hot : TICK_LOOKS.rest;
      write.attribute(line, "d", levelLineOf(slab, offset));
      write.style(tick, "transform", `translate(0px, ${offset.rise}px)`);
      write.attribute(tickLine, "d", look.d);
      write.attribute(tickLine, "stroke-width", look.width);
      write.attribute(tickDot, "r", look.r);
    }

    for (const { plate, lift, dashes, el } of lifted) {
      write.attribute(el, "d", liftDashesOf(dashes, offsets.get(plate)!, offsets.get(lift)!));
    }
  };
}

export function drawRing(ids: HeroIds) {
  const outer = planLength(SHEET.radius) * 0.72;
  const r1 = outer - 34;
  const r2 = outer - 4;
  const step = (2 * Math.PI) / RING_PAGES.length;
  const at = (r: number, angle: number) => project(...polar(ax, ay, r, angle)).join(" ");
  const arc = (r: number, angle: number, sweep: number) => {
    const { rx, ry } = circleOnSheet(r);
    return `A${rx} ${ry} 0 0 ${sweep} ${at(r, angle)}`;
  };
  const annulus = (r: number) => {
    const { rx, ry } = circleOnSheet(r);
    return `M${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}Z`;
  };

  const cells = RING_PAGES.map((page, i) => {
    const a0 = -Math.PI / 2 + i * step + 0.004;
    const a1 = a0 + step - 0.008;
    const am = (a0 + a1) / 2;
    const [tx, ty] = polar(ax, ay, (r1 + r2) / 2, am);
    const flip = pointsToViewer([Math.cos(am), Math.sin(am)]) ? 180 : 0;
    const isLit = i % 2 === 0;
    return {
      cell: h("path", {
        d: `M${at(r2, a0)}${arc(r2, a1, 1)}L${at(r1, a1)}${arc(r1, a0, 0)}Z`,
        ...(isLit ? { fill: "var(--limb)" } : hairline("var(--primary-2)")),
      }),
      label: h(
        "text",
        {
          x: tx,
          y: ty,
          transform: `rotate(${round((am * 180) / Math.PI + 90 + flip)} ${tx} ${ty})`,
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-family": MONO,
          "font-size": 12.5,
          "font-stretch": "75%",
          "letter-spacing": -0.35,
          fill: isLit ? "var(--limb-ink)" : "var(--primary)",
        },
        `/${page}`,
      ),
    };
  });

  const ticks: [Point, Point][] = [];
  for (let i = 0; i < 360; i++) {
    const angle = (i / 360) * 2 * Math.PI;
    const length = i % 10 === 0 ? 22 : i % 5 === 0 ? 12 : 6;
    ticks.push([polar(ax, ay, r1 - 10, angle), polar(ax, ay, r1 - 10 - length, angle)]);
  }

  return h("g", { id: ids.of("ring-body") }, [
    originCircle(outer, hairline("var(--primary)", 1.25)),
    h("path", { d: annulus(r2) + annulus(r1 - 10), "fill-rule": "evenodd", fill: "var(--bg)" }),
    ...cells.map(({ cell }) => cell),
    h(
      "g",
      { transform: planTransform() },
      cells.map(({ label }) => label),
    ),
    originCircle(r1 - 10, hairline()),
    segments(ticks, hairline()),
    originCircle(r1 - 60, hairline("var(--primary-3)")),
    originCircle(r1 - 66, { ...hairline("var(--primary-3)"), "stroke-dasharray": "2 5" }),
  ]);
}

export function drawPin(ids: HeroIds) {
  const reach = planLength(SHEET.radius) - 40;
  return h("g", { id: ids.of("pin-body") }, [
    originCircle(96, hairline("var(--primary)")),
    originCircle(36, hairline("var(--primary)")),
    originCircle(7, { fill: "var(--primary)" }),
    segments(
      [
        [
          [ax - reach, ay],
          [ax + reach, ay],
        ],
        [
          [ax, ay - reach],
          [ax, ay + reach],
        ],
      ],
      { ...hairline(), "stroke-dasharray": "24 6 4 6" },
    ),
  ]);
}

export const drawSceneDefs = (ids: HeroIds) => [
  h(
    "pattern",
    {
      id: ids.hatch,
      patternUnits: "userSpaceOnUse",
      width: 7,
      height: 7,
      patternTransform: "rotate(45)",
    },
    [
      h("rect", { width: 7, height: 7, fill: "var(--shade)" }),
      h("path", {
        d: "M0 0V7",
        stroke: "var(--primary)",
        "stroke-width": 1,
        "stroke-opacity": 0.35,
      }),
    ],
  ),
];
