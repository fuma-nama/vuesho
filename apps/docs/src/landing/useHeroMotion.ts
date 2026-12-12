import { onBeforeUnmount, onMounted, type Ref } from "vue";
import { contains, type Box } from "./geometry";
import { playBand } from "./HeroBand.vue";
import { playMarks } from "./HeroMarks.vue";
import { createWriter, type Draw, type Frame, type Pointer } from "./motion";
import { faceOf, STACK } from "./plates";
import { createRasterizer } from "./raster";
import { SCORE, ticks } from "./score";
import { SHEET } from "./sheet";
import { createOffsets, createScene, moveOffsets } from "./stack";
import { playSweep } from "./sweep";
import { playTear } from "./tears";
import {
  createViewport,
  measureViewport,
  paintViewport,
  rasterizeViewport,
  type Painter,
  type SceneGroup,
  type ScenePart,
  type Viewport,
} from "./viewports";

interface Options {
  root: Readonly<Ref<HTMLElement | null>>;
  picture: Readonly<Ref<HTMLElement | null>>;
  stage: Box;
}

interface Clock {
  elapsed: number;
  last?: number;
  drawn: number;
}

const { frame: FRAME } = SCORE.loop;
const { ease } = SCORE.pointer;
const [cx, cy] = SHEET.centre;
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const DARK = "(prefers-color-scheme: dark)";
const POINTING = "(hover: hover) and (pointer: fine) and (width >= 80rem)";
const SETTLE = 200;
const PLAYS = [playTear, playSweep, playMarks, playBand];
const FACES = STACK.toReversed().map((plate) => ({ plate, face: faceOf(plate) }));

export function useHeroMotion({ root, picture, stage }: Options) {
  let stop = () => {};
  onMounted(() => {
    if (root.value && picture.value) stop = playHero(root.value, picture.value, stage);
  });
  onBeforeUnmount(() => stop());
}

async function introEndOf(root: HTMLElement) {
  const animations = root.getAnimations({ subtree: true });
  await Promise.allSettled(animations.map((animation) => animation.ready));

  let end = -Infinity;
  for (const { startTime, effect } of animations) {
    if (typeof startTime !== "number" || !effect) continue;
    end = Math.max(end, startTime + Number(effect.getComputedTiming().endTime));
  }
  return end;
}

const restingPointer = (): Pointer => ({ lean: [0, 0], aim: [0, 0] });

const clamp = (n: number) => Math.max(-1, Math.min(1, n));

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function showCanvas(viewport: Viewport, isShown: boolean) {
  viewport.canvas.style.visibility = isShown ? "visible" : "";
  for (const el of viewport.scene) el.style.visibility = isShown ? "hidden" : "";
}

function playHero(root: HTMLElement, picture: HTMLElement, stage: Box) {
  const write = createWriter();
  const offsets = createOffsets();
  const rasterizer = createRasterizer(root);
  const reducedMotion = matchMedia(REDUCED_MOTION);
  const dark = matchMedia(DARK);
  const pointing = matchMedia(POINTING);
  const viewports = [...root.querySelectorAll<HTMLCanvasElement>("canvas[data-viewport]")].map(
    createViewport,
  );
  const runs = new Map<Viewport, AbortController>();
  const ready = new Set<Viewport>();
  const painted = new Set<Viewport>();
  let pointer = restingPointer();
  let draws: Draw[] = [];
  let scene: ScenePart[] | undefined;
  let clock: Clock | undefined;
  let frameId = 0;
  let isRunning = false;
  let isSeen = true;
  let isStopped = false;
  let starts = 0;

  function rest(viewport: Viewport) {
    runs.get(viewport)?.abort();
    runs.delete(viewport);
    ready.delete(viewport);
    painted.delete(viewport);
    showCanvas(viewport, false);
    for (const raster of viewport.rasters.values()) raster.image.close();
    viewport.rasters.clear();
  }

  async function prepare(viewport: Viewport, delay = 0) {
    rest(viewport);
    if (!scene) return;

    const run = new AbortController();
    runs.set(viewport, run);
    try {
      if (delay) await wait(delay);
      run.signal.throwIfAborted();
      if (!measureViewport(viewport)) return;

      const { mode, rasters } = await rasterizeViewport(viewport, scene, rasterizer, run.signal);
      viewport.mode = mode;
      viewport.colors.clear();
      viewport.rasters = rasters;
      ready.add(viewport);
    } catch (error) {
      if (!run.signal.aborted) reportError(error);
    }
  }

  function paint(frame: Frame) {
    if (!scene || !ready.size) return;

    const painters = scene.map((part): [SceneGroup, Painter] => [part.group, part.at(frame)]);
    for (const viewport of ready) {
      paintViewport(viewport, painters);
      if (painted.has(viewport)) continue;
      painted.add(viewport);
      showCanvas(viewport, true);
    }
  }

  function draw(tau: number) {
    moveOffsets(offsets, tau, pointer);
    const frame = { tau, pointer, offsets };
    for (const drawFeature of draws) drawFeature(frame);
    paint(frame);
  }

  function follow() {
    const { lean, aim } = pointer;
    lean[0] += (aim[0] - lean[0]) * ease;
    lean[1] += (aim[1] - lean[1]) * ease;
  }

  function onFrame(now: number) {
    frameId = requestAnimationFrame(onFrame);
    if (!clock) return;

    clock.last ??= now;
    clock.elapsed += (now - clock.last) / 1000;
    clock.last = now;

    const tick = ticks(clock.elapsed, FRAME);
    if (tick === clock.drawn) return;
    for (let k = clock.drawn; k < tick; k++) follow();
    clock.drawn = tick;
    draw(tick * FRAME);
  }

  function update() {
    const shouldRun = !!clock && isSeen && !document.hidden && !isStopped;
    if (shouldRun === isRunning) return;
    isRunning = shouldRun;
    if (shouldRun) {
      frameId = requestAnimationFrame(onFrame);
    } else {
      cancelAnimationFrame(frameId);
      if (clock) clock.last = undefined;
    }
  }

  function start() {
    const run = ++starts;
    const hasDrawn = !!clock && clock.drawn >= 0;
    clock = undefined;
    scene = undefined;
    update();
    pointer = restingPointer();
    draws = PLAYS.map((play) => play(root, write));
    for (const viewport of viewports) rest(viewport);
    if (reducedMotion.matches) {
      if (hasDrawn) draw(0);
      return;
    }

    void introEndOf(root).then(async (introEnd) => {
      await wait(introEnd - performance.now());
      if (run !== starts || isStopped) return;
      scene = createScene(root);
      await Promise.all(viewports.map((viewport) => prepare(viewport)));
      if (run !== starts || isStopped) return;
      clock = { elapsed: 0, drawn: -1 };
      update();
    });
  }

  function aim(event: PointerEvent) {
    const box = picture.getBoundingClientRect();
    const x = stage.x + ((event.clientX - box.left) * stage.w) / box.width;
    const y = stage.y + ((event.clientY - box.top) * stage.h) / box.height;
    pointer.aim = [clamp((x - cx) / cx), clamp((y - cy) / (SHEET.height / 2))];
    pointer.at = [x, y];
    pointer.over = FACES.find(({ plate, face }) => {
      const { dx, dy } = offsets.get(plate)!;
      return contains(face, [x - dx, y - dy]);
    })?.plate.part.name;
  }

  function leave() {
    pointer.aim = [0, 0];
    pointer.at = undefined;
    pointer.over = undefined;
  }

  function listen() {
    if (pointing.matches) {
      root.addEventListener("pointermove", aim);
      root.addEventListener("pointerleave", leave);
    } else {
      root.removeEventListener("pointermove", aim);
      root.removeEventListener("pointerleave", leave);
      leave();
    }
  }

  function recolor() {
    if (!scene || !rasterizer.hasNewColors()) return;
    for (const viewport of viewports) void prepare(viewport);
  }

  const seen = new IntersectionObserver((entries) => {
    isSeen = entries[entries.length - 1].isIntersecting;
    update();
  });
  const resized = new ResizeObserver((entries) => {
    if (!scene) return;
    for (const { target } of entries) {
      void prepare(
        viewports.find((viewport) => viewport.canvas === target)!,
        SETTLE,
      );
    }
  });
  const themed = new MutationObserver(recolor);
  seen.observe(root);
  for (const viewport of viewports) resized.observe(viewport.canvas);
  themed.observe(document.documentElement, { attributes: true });
  document.addEventListener("visibilitychange", update);
  reducedMotion.addEventListener("change", start);
  dark.addEventListener("change", recolor);
  pointing.addEventListener("change", listen);
  listen();
  start();

  return () => {
    isStopped = true;
    update();
    seen.disconnect();
    resized.disconnect();
    themed.disconnect();
    for (const viewport of viewports) rest(viewport);
    document.removeEventListener("visibilitychange", update);
    reducedMotion.removeEventListener("change", start);
    dark.removeEventListener("change", recolor);
    pointing.removeEventListener("change", listen);
    root.removeEventListener("pointermove", aim);
    root.removeEventListener("pointerleave", leave);
  };
}
