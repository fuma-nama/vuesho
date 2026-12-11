import { CAMERA, mirrorInPlan, project, standAt, type Level } from "./camera";
import { cornersOf, type Box, type Point } from "./geometry";
import { PARTS, type Part } from "./parts";

interface Chamfer {
  r: number;
  corner: number;
}

export interface Slab extends Level {
  part: Part;
  isSource: boolean;
  chamfer?: Chamfer;
  tab?: Box;
}

export interface Lift extends Box {
  rise: number;
  pocket: string;
}

export interface Plate extends Slab {
  lift?: Lift;
  keep: Box[];
  pointer?: Point;
}

export const THICKNESS = 8;

export const PLATES: Plate[] = PARTS.map((part) => {
  const { crop, k, chamfer, tab, lift, pointer } = part;
  const level = standAt(crop.w * k, crop.h * k, part.at, part.z);
  const toPlan = ([x, y]: Point): Point => [level.x + (x - crop.x) * k, level.y + (y - crop.y) * k];
  const boxToPlan = ({ x, y, w, h }: Box): Box => {
    const [px, py] = toPlan([x, y]);
    return { x: px, y: py, w: w * k, h: h * k };
  };

  return {
    ...level,
    part,
    isSource: false,
    chamfer: chamfer && { r: chamfer.r * k, corner: chamfer.corner },
    tab: tab && boxToPlan({ x: crop.x + tab.x, y: crop.y - tab.h, w: tab.w, h: tab.h }),
    lift: lift && {
      ...boxToPlan({ x: crop.x + lift.x, y: crop.y + lift.y, w: lift.w, h: lift.h }),
      rise: lift.rise * k,
      pocket: lift.pocket,
    },
    keep: part.keep.map(boxToPlan),
    pointer: pointer && toPlan(pointer),
  };
});

function toSource(plate: Plate): Slab {
  const level = mirrorInPlan(plate);
  const { chamfer, tab } = plate;

  return {
    ...level,
    part: plate.part,
    isSource: true,
    chamfer: chamfer && { ...chamfer, corner: (chamfer.corner + 2) % 4 },
    tab: tab && { ...tab, x: 2 * CAMERA.origin[0] - tab.x - tab.w, y: level.y + level.h },
  };
}

export const SOURCES = PLATES.map(toSource);

const SOURCE_OF_PART = new Map(SOURCES.map((source) => [source.part, source]));

export const sourceOf = (plate: Plate) => SOURCE_OF_PART.get(plate.part)!;

export const SLABS: Slab[] = [...PLATES, ...SOURCES];

export const STACK = [...PLATES].sort((a, b) => a.z - b.z);

export function outline(box: Box, chamfer?: Chamfer): Point[] {
  const points = cornersOf(box);
  if (!chamfer) return points;

  const { r, corner } = chamfer;
  const [cx, cy] = points[corner];
  const toward = ([px, py]: Point): Point => [
    cx + Math.sign(px - cx) * r,
    cy + Math.sign(py - cy) * r,
  ];
  return [
    ...points.slice(0, corner),
    toward(points[(corner + 3) % 4]),
    toward(points[(corner + 1) % 4]),
    ...points.slice(corner + 1),
  ];
}

export const faceOf = (slab: Slab) =>
  outline(slab, slab.chamfer).map(([x, y]) => project(x, y, slab.z));

export const keyOf = (slab: Slab) => (slab.isSource ? `${slab.part.name}-source` : slab.part.name);
