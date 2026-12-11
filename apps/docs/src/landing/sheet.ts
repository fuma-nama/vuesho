import type { Box, Point } from "./geometry";

export const SHEET = {
  width: 1440,
  height: 900,
  cell: 24,
  frame: { x: 24, y: 72, w: 1392, h: 816 },
  centre: [720, 480] as Point,
  radius: 17 * 24,
  band: { top: 384, bottom: 576 },
  margin: 2,
};

export const QUARTER_CELL = SHEET.cell / 4;

export const snapToGrid = (n: number) => Math.round(n / QUARTER_CELL) * QUARTER_CELL;

const { frame, cell, margin } = SHEET;

export const INNER: Box = {
  x: frame.x + margin * cell,
  y: frame.y + margin * cell,
  w: frame.w - 2 * margin * cell,
  h: frame.h - 2 * margin * cell,
};

export const mirrorOnSheet = ({ x, y, w, h }: Box): Box => ({
  x: 2 * SHEET.centre[0] - x - w,
  y: 2 * SHEET.centre[1] - y - h,
  w,
  h,
});
