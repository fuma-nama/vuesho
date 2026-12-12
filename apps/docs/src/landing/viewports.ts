import { CAMERA, PLAN_AROUND_CENTRE, SHEET_TO_PLAN, type Matrix } from "./camera";
import { colorModeOf, type ColorMode } from "./color-mode";
import { intersectionOf, padded, type Box, type Point } from "./geometry";
import type { Frame } from "./motion";
import type { Rasterizer } from "./raster";

export const SCENE_GROUPS = [
  "levels",
  "sources",
  "ring",
  "pin",
  "ties",
  "plates",
  "ghosts",
  "glitches",
] as const;

export type SceneGroup = (typeof SCENE_GROUPS)[number];

export interface Sprite {
  key: string;
  element: Element;
  box: Box;
  inPlan?: true;
  mode?: ColorMode;
}

export type Painter = (viewport: Viewport) => void;

export interface ScenePart {
  group: SceneGroup;
  sprites: Sprite[];
  at: (frame: Frame) => Painter;
}

export interface Paint {
  fill?: string;
  stroke?: string;
  width?: number;
  dash?: number[];
}

interface Raster {
  image: ImageBitmap;
  box: Box;
}

export interface Viewport {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  svg: SVGSVGElement;
  scene: SVGElement[];
  groups: SceneGroup[];
  box: Box;
  scale: number;
  mode: ColorMode;
  rasters: Map<string, Raster>;
  colors: Map<string, string>;
}

const REACH = 96;

const isSceneGroup = (group: string): group is SceneGroup =>
  (SCENE_GROUPS as readonly string[]).includes(group);

export function createViewport(canvas: HTMLCanvasElement): Viewport {
  const scene = [...canvas.parentElement!.querySelectorAll<SVGElement>("[data-scene]")];
  if (!scene[0]?.ownerSVGElement) {
    throw new Error("The hero's canvas needs a [data-scene] SVG group beside it to paint over.");
  }
  const groups = canvas.dataset.viewport!.split(" ");
  const unknown = groups.find((group) => !isSceneGroup(group));
  if (unknown) {
    throw new Error(
      `The hero's canvas paints "${unknown}", which isn't a scene group: use ${SCENE_GROUPS.join(", ")}.`,
    );
  }

  return {
    canvas,
    context: canvas.getContext("2d")!,
    svg: scene[0].ownerSVGElement,
    scene,
    groups: groups.filter(isSceneGroup),
    box: { x: 0, y: 0, w: 0, h: 0 },
    scale: 0,
    mode: "light",
    rasters: new Map(),
    colors: new Map(),
  };
}

function sheetBoxOf(screen: DOMMatrix, rect: DOMRect): Box {
  const inverse = screen.inverse();
  const from = new DOMPoint(rect.left, rect.top).matrixTransform(inverse);
  const to = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse);
  return { x: from.x, y: from.y, w: to.x - from.x, h: to.y - from.y };
}

export const boxOf = (element: SVGGraphicsElement) =>
  padded(sheetBoxOf(element.ownerSVGElement!.getScreenCTM()!, element.getBoundingClientRect()), 4);

export function measureViewport(viewport: Viewport) {
  const { canvas, svg } = viewport;
  const rect = canvas.getBoundingClientRect();
  const screen = svg.getScreenCTM();
  if (!rect.width || !rect.height || !screen) return false;

  canvas.width = Math.round(rect.width * devicePixelRatio);
  canvas.height = Math.round(rect.height * devicePixelRatio);
  viewport.box = sheetBoxOf(screen, rect);
  viewport.scale = canvas.width / viewport.box.w;
  return true;
}

function snapToPixels({ box, scale }: Viewport, { x, y, w, h }: Box): Box {
  const left = Math.floor((x - box.x) * scale);
  const top = Math.floor((y - box.y) * scale);
  const right = Math.ceil((x + w - box.x) * scale);
  const bottom = Math.ceil((y + h - box.y) * scale);
  return {
    x: box.x + left / scale,
    y: box.y + top / scale,
    w: (right - left) / scale,
    h: (bottom - top) / scale,
  };
}

export async function rasterizeViewport(
  viewport: Viewport,
  parts: ScenePart[],
  rasterizer: Rasterizer,
  signal: AbortSignal,
) {
  const mode = colorModeOf(viewport.canvas);
  const reach = padded(viewport.box, REACH);
  const rasters = new Map<string, Raster>();
  try {
    for (const part of parts) {
      if (!viewport.groups.includes(part.group)) continue;
      for (const { key, element, box: area, inPlan, mode: shownIn } of part.sprites) {
        const shown = inPlan ? area : intersectionOf(area, reach);
        if ((shownIn && shownIn !== mode) || !shown) continue;

        const box = inPlan ? shown : snapToPixels(viewport, shown);
        const scale = inPlan ? viewport.scale * CAMERA.scale : viewport.scale;
        const transform = inPlan ? `matrix(${SHEET_TO_PLAN.join(" ")})` : undefined;
        const image = await rasterizer
          .rasterize(
            { element, box, transform },
            Math.round(box.w * scale),
            Math.round(box.h * scale),
          )
          .catch((error: unknown) => {
            throw new Error(`The hero couldn't rasterize "${key}".`, { cause: error });
          });
        rasters.set(key, { image, box });
        signal.throwIfAborted();
      }
    }
  } catch (error) {
    for (const raster of rasters.values()) raster.image.close();
    throw error;
  }
  return { mode, rasters };
}

function colorOf(viewport: Viewport, css: string) {
  let color = viewport.colors.get(css);
  if (!color) {
    viewport.canvas.style.color = css;
    color = getComputedStyle(viewport.canvas).color;
    viewport.colors.set(css, color);
  }
  return color;
}

export function setSheetTransform(viewport: Viewport, matrix?: Matrix) {
  const { context, box, scale } = viewport;
  context.setTransform(scale, 0, 0, scale, -box.x * scale, -box.y * scale);
  if (matrix) context.transform(...matrix);
}

const pixelOf = (viewport: Viewport, n: number) => Math.round(n * viewport.scale);

export function paintRaster(viewport: Viewport, key: string, dx = 0, dy = 0, cell?: Box) {
  const raster = viewport.rasters.get(key);
  const part = raster && cell ? intersectionOf(cell, raster.box) : raster?.box;
  if (!raster || !part) return;

  const sx = pixelOf(viewport, part.x - raster.box.x);
  const sy = pixelOf(viewport, part.y - raster.box.y);
  const sw = pixelOf(viewport, part.x + part.w - raster.box.x) - sx;
  const sh = pixelOf(viewport, part.y + part.h - raster.box.y) - sy;
  if (sw <= 0 || sh <= 0) return;

  const x = pixelOf(viewport, raster.box.x - viewport.box.x) + pixelOf(viewport, dx) + sx;
  const y = pixelOf(viewport, raster.box.y - viewport.box.y) + pixelOf(viewport, dy) + sy;
  viewport.context.setTransform(1, 0, 0, 1, 0, 0);
  viewport.context.drawImage(raster.image, sx, sy, sw, sh, x, y, sw, sh);
}

export function paintTurned(viewport: Viewport, key: string, degrees: number) {
  const raster = viewport.rasters.get(key);
  if (!raster) return;

  const { context } = viewport;
  const { x, y, w, h } = raster.box;
  setSheetTransform(viewport, PLAN_AROUND_CENTRE);
  context.rotate((degrees * Math.PI) / 180);
  context.imageSmoothingQuality = "high";
  context.drawImage(raster.image, x, y, w, h);
}

export function paintPath(viewport: Viewport, path: Path2D, paint: Paint, matrix?: Matrix) {
  const { context } = viewport;
  setSheetTransform(viewport, matrix);
  if (paint.fill) {
    context.fillStyle = colorOf(viewport, paint.fill);
    context.fill(path);
  }
  if (paint.stroke) {
    context.strokeStyle = colorOf(viewport, paint.stroke);
    context.lineWidth = paint.width ?? 1;
    context.miterLimit = 4;
    context.setLineDash(paint.dash ?? []);
    context.stroke(path);
  }
}

export function fillBox(viewport: Viewport, box: Box, fill: string, at: Point) {
  const { context } = viewport;
  setSheetTransform(viewport, [1, 0, 0, 1, ...at]);
  context.fillStyle = colorOf(viewport, fill);
  context.fillRect(box.x, box.y, box.w, box.h);
}

export function clipToBox(viewport: Viewport, box: Box, matrix: Matrix) {
  const { context } = viewport;
  setSheetTransform(viewport, matrix);
  context.beginPath();
  context.rect(box.x, box.y, box.w, box.h);
  context.clip();
}

export function paintViewport(viewport: Viewport, painters: [SceneGroup, Painter][]) {
  const { context, canvas } = viewport;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, canvas.width, canvas.height);
  for (const [group, paint] of painters) {
    if (!viewport.groups.includes(group)) continue;
    context.save();
    paint(viewport);
    context.restore();
  }
}
