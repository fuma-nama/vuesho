export type Point = [number, number];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const round = (n: number) => Math.round(n * 100) / 100;

export const polar = (cx: number, cy: number, r: number, angle: number): Point => [
  round(cx + r * Math.cos(angle)),
  round(cy + r * Math.sin(angle)),
];

export const cornersOf = ({ x, y, w, h }: Box): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

export const roundInPlan = (n: number) => Math.round(n * 1000) / 1000;

export const pathOf = (points: Point[]) =>
  `M${points.map(([x, y]) => `${roundInPlan(x)} ${roundInPlan(y)}`).join("L")}Z`;

export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

export const padded = ({ x, y, w, h }: Box, n: number): Box => ({
  x: x - n,
  y: y - n,
  w: w + 2 * n,
  h: h + 2 * n,
});

export function contains(polygon: Point[], [px, py]: Point): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function starPath([x, y]: Point, r: number): string {
  const k = r * 0.16;
  return `M${x} ${y - r}L${x + k} ${y - k}L${x + r} ${y}L${x + k} ${y + k}L${x} ${y + r}L${x - k} ${y + k}L${x - r} ${y}L${x - k} ${y - k}Z`;
}

export const inBox = ({ x, y, w, h }: Box, [px, py]: Point) =>
  px >= x && px <= x + w && py >= y && py <= y + h;

export function boundsOf(points: Point[]): Box {
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.floor(Math.min(...xs));
  const y = Math.floor(Math.min(...ys));
  return { x, y, w: Math.ceil(Math.max(...xs)) - x, h: Math.ceil(Math.max(...ys)) - y };
}

export function intersectionOf(a: Box, b: Box): Box | undefined {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : undefined;
}
