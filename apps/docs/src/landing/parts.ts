import { otherMode, type ColorMode } from "./color-mode";
import type { Box, Point } from "./geometry";
import type { Effect } from "./glitches";
import apiDark from "./crops/api-dark.webp?no-inline";
import apiLight from "./crops/api-light.webp?no-inline";
import codeDark from "./crops/code-dark.webp?no-inline";
import codeLight from "./crops/code-light.webp?no-inline";
import playgroundDark from "./crops/playground-dark.webp?no-inline";
import playgroundLight from "./crops/playground-light.webp?no-inline";
import searchDark from "./crops/search-dark.webp?no-inline";
import searchLight from "./crops/search-light.webp?no-inline";
import shellDark from "./crops/shell-dark.webp?no-inline";
import shellLight from "./crops/shell-light.webp?no-inline";
import titleDark from "./crops/title-dark.webp?no-inline";
import titleLight from "./crops/title-light.webp?no-inline";

export const GROUNDS = {
  page: { dark: "rgb(10 14 13)", light: "rgb(244 248 247)" },
  side: { dark: "rgb(18 22 21)", light: "rgb(234 239 238)" },
  card: { dark: "rgb(17 21 20)", light: "rgb(248 251 250)" },
};

export interface Part {
  name: string;
  crops: Record<ColorMode, string>;
  crop: Box;
  k: number;
  at: Point;
  z: number;
  ground: keyof typeof GROUNDS;
  inOtherMode?: true;
  chamfer?: { r: number; corner: number };
  tab?: { x: number; w: number; h: number };
  lift?: Box & { rise: number; pocket: string };
  keep: Box[];
  pointer?: Point;
  tied?: true;
  meetsAxis?: true;
  source: { text: string; x?: number; y?: number; rule?: true };
  effects: Effect[];
}

export const captureMode = (part: Part, mode: ColorMode) =>
  part.inOtherMode ? otherMode(mode) : mode;

export const PARTS: Part[] = [
  {
    name: "title",
    crops: { dark: titleDark, light: titleLight },
    crop: { x: 318, y: 88, w: 340, h: 92 },
    k: 0.88,
    at: [739.5, 350.5],
    z: 218,
    ground: "page",
    inOtherMode: true,
    keep: [{ x: 318, y: 146, w: 150, h: 28 }],
    lift: { x: 0, y: 4, w: 152, h: 38, rise: 76, pocket: "title: Routing" },
    tied: true,
    meetsAxis: true,
    source: { text: "---\ntitle: Routing\ndescription: How file paths\n  become URLs.", y: 22 },
    effects: [],
  },
  {
    name: "shell",
    crops: { dark: shellDark, light: shellLight },
    crop: { x: 0, y: 0, w: 280, h: 331 },
    k: 0.66,
    at: [861, 326],
    z: 262,
    ground: "side",
    keep: [
      { x: 14, y: 14, w: 250, h: 42 },
      { x: 12, y: 70, w: 246, h: 94 },
      { x: 16, y: 192, w: 236, h: 134 },
    ],
    tied: true,
    source: {
      text: "paths:\n  /get:\n    get:\n      operationId: echoQuery\n      summary: Echo the query\n      description: Returns the query parameters and the headers of the request.\n      tags: [Requests]\n      parameters:\n        - name: name\n          in: query\n          description: A name to echo back.\n          schema:\n            type: string",
      rule: true,
    },
    effects: [],
  },
  {
    name: "code",
    crops: { dark: codeDark, light: codeLight },
    crop: { x: 0, y: 0, w: 333, h: 111 },
    k: 0.792,
    at: [834.5, 231],
    z: 280,
    ground: "card",
    chamfer: { r: 20, corner: 1 },
    keep: [{ x: 0, y: 0, w: 333, h: 46 }],
    source: {
      text: '```md tab="VitePress"\n::: warning Watch out\nThis API is experimental.\n:::\n',
    },
    effects: [
      {
        fx: "break",
        edge: "right",
        span: [0.25, 1],
        dir: [0.86, -0.5],
        depth: 30,
        inside: 30,
        density: 0.6,
        seed: 14,
      },
      { fx: "void", at: [0.78, 0.78], size: [24, 12], star: 4 },
      { fx: "dither", at: [0.55, 0.92], size: [24, 6] },
    ],
  },
  {
    name: "api",
    crops: { dark: apiDark, light: apiLight },
    crop: { x: 285, y: 80, w: 718, h: 240 },
    k: 0.59,
    at: [1028, 303],
    z: 306,
    ground: "page",
    keep: [
      { x: 290, y: 92, w: 178, h: 38 },
      { x: 290, y: 146, w: 708, h: 30 },
      { x: 290, y: 196, w: 218, h: 36 },
      { x: 290, y: 268, w: 696, h: 48 },
    ],
    source: {
      text: "/anything/notes:\n  post:\n    operationId: createNote\n    summary: Create a note\n    description: Echoes a note sent as JSON.\n      httpbin keeps nothing, so the note\n      is only in the response.\n    tags: [Requests]\n    requestBody:\n      required: true",
    },
    effects: [
      {
        fx: "break",
        edge: "right",
        span: [0, 1],
        dir: [0.86, -0.5],
        depth: 60,
        inside: 66,
        density: 0.85,
        seed: 11,
      },
      {
        fx: "break",
        edge: "back",
        span: [0.84, 1],
        dir: [0.4, -0.92],
        depth: 30,
        inside: 12,
        density: 0.55,
        seed: 15,
      },
      { fx: "debris", edge: "right", t: 0.3, dir: [0.86, -0.5], count: 7, spread: 44, seed: 21 },
      { fx: "void", at: [0.78, 0.555], size: [24, 12], star: 4 },
      { fx: "scan", at: [0.62, 0.56], size: [36, 6] },
      { fx: "slice", at: [0.95, 0.6], size: [24, 6], shift: -12 },
    ],
  },
  {
    name: "search",
    crops: { dark: searchDark, light: searchLight },
    crop: { x: 400, y: 200, w: 300, h: 120 },
    k: 0.88,
    at: [1037, 225.5],
    z: 333,
    ground: "card",
    tab: { x: 38, w: 76, h: 12 },
    keep: [
      { x: 404, y: 206, w: 110, h: 44 },
      { x: 406, y: 262, w: 110, h: 52 },
    ],
    pointer: [502, 300],
    source: {
      text: "## Route Priority\n\nWhen several pages match a URL, the most specific one renders it:\n\n1. A page at that exact path: a custom page without params, a page that",
    },
    effects: [
      {
        fx: "break",
        edge: "right",
        span: [0, 1],
        dir: [0.86, -0.5],
        depth: 60,
        inside: 66,
        density: 0.85,
        seed: 12,
      },
      {
        fx: "break",
        edge: "back",
        span: [0.7, 1],
        dir: [0.3, -1],
        depth: 24,
        inside: 18,
        density: 0.7,
        seed: 18,
      },
      { fx: "debris", edge: "right", t: 0.2, dir: [0.86, -0.5], count: 5, spread: 36, seed: 22 },
      { fx: "slice", at: [0.86, 0.5], size: [36, 6], shift: 12 },
      { fx: "neg", at: [0.62, 0.3], size: [24, 12] },
    ],
  },
  {
    name: "playground",
    crops: { dark: playgroundDark, light: playgroundLight },
    crop: { x: 98, y: 74, w: 1246, h: 189 },
    k: 0.4012,
    at: [975, 373.5],
    z: 271,
    ground: "card",
    keep: [
      { x: 98, y: 80, w: 1246, h: 46 },
      { x: 98, y: 136, w: 684, h: 82 },
    ],
    tied: true,
    source: {
      text: "Note:\n  type: object\n  properties:\n    title:\n      type: string\n      description: The title of the note.",
      rule: true,
    },
    effects: [
      {
        fx: "break",
        edge: "right",
        span: [0, 1],
        dir: [0.3, 1],
        depth: 66,
        inside: 60,
        density: 0.8,
        seed: 13,
      },
      {
        fx: "break",
        edge: "front",
        span: [0.72, 1],
        dir: [0.3, 1],
        depth: 54,
        inside: 18,
        density: 0.65,
        seed: 16,
      },
      { fx: "debris", edge: "right", t: 0.8, dir: [0.3, 1], count: 6, spread: 40, seed: 23 },
      { fx: "mosaic", at: [0.72, 0.7], size: [24, 6] },
    ],
  },
];
