import { round, type Box, type Point } from "./geometry";
import { SHEET } from "./sheet";

export interface Level extends Box {
  z: number;
}

export const CAMERA = { turn: -30, elevation: 26, scale: 0.8, origin: [720, 450] as Point };

const turn = (CAMERA.turn * Math.PI) / 180;
const elevation = (CAMERA.elevation * Math.PI) / 180;
const cosT = Math.cos(turn);
const sinT = Math.sin(turn);
const sinE = Math.sin(elevation);
const cosE = Math.cos(elevation);
const { scale } = CAMERA;
const [ax, ay] = CAMERA.origin;
const [cx, cy] = SHEET.centre;

export function project(x: number, y: number, z = 0): Point {
  const u = x - ax;
  const v = y - ay;
  return [
    round(cx + scale * (u * cosT - v * sinT)),
    round(cy + scale * ((u * sinT + v * cosT) * sinE - z * cosE)),
  ];
}

export const heightOnSheet = (z: number) => scale * cosE * z;

export const planLength = (sheetLength: number) => sheetLength / scale;

const PLAN = [scale * cosT, scale * sinT * sinE, -scale * sinT, scale * cosT * sinE];
const [pa, pb, pc, pd] = PLAN;
const det = pa * pd - pb * pc;
const PLAN_INVERSE = [pd / det, -pb / det, -pc / det, pa / det];

const matrixOf = (values: number[], separator: string) =>
  values.map((n) => Math.round(n * 1e6) / 1e6).join(separator);

export function planTransform(z = 0): string {
  return `matrix(${matrixOf(PLAN, " ")} ${round(cx - pa * ax - pc * ay)} ${round(cy - pb * ax - pd * ay - heightOnSheet(z))})`;
}

export const circleOnSheet = (r: number) => ({
  rx: round(scale * r),
  ry: round(scale * r * sinE),
});

export const restingShift = (z: number) => round(-heightOnSheet(z));

export const atHeight = (z: number) => `translate(0 ${restingShift(z)})`;

export const pointsToViewer = ([dx, dy]: Point) => dx * sinT + dy * cosT > 0;

export function standAt(w: number, h: number, [X, Y]: Point, z: number): Level {
  const a = (X - cx) / scale;
  const b = ((Y - cy) / scale + z * cosE) / sinE;
  return { x: ax + a * cosT + b * sinT, y: ay + b * cosT - a * sinT - h, w, h, z };
}

export const mirrorInPlan = ({ x, y, w, h, z }: Level): Level => ({
  x: 2 * ax - x - w,
  y: 2 * ay - y - h,
  w,
  h,
  z: -z,
});

export function planTurn(degrees: number): string {
  return `translate(${cx}px, ${cy}px) matrix(${matrixOf(PLAN, ", ")}, 0, 0) rotate(${degrees}deg) matrix(${matrixOf(PLAN_INVERSE, ", ")}, 0, 0) translate(${-cx}px, ${-cy}px)`;
}
