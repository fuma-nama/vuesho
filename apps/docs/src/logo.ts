import { h, type FunctionalComponent } from "vue";

/**
 * The paints of the book. It keeps its colors in both color modes, like a printed logo: a patina green cover, cream
 * pages, steel corners and copper fittings. Only its outline and its shadow change, so it stands out on a light page
 * and on a dark one.
 */
const body = {
  ink: "#17201f",
  cover: "#3d887d",
  coverLit: "#62ad9f",
  coverShade: "#2c6b62",
  spine: "#24524c",
  paper: "#f4efe1",
  page: "#c9bfa6",
  steel: "#c9d1d0",
  copper: "#c8743f",
  copperLit: "#eba06a",
  copperShade: "#8f4a25",
};

/** The paints of the mark in each color mode. `theme.css` sets its `--logo-outline` and `--logo-shadow` to them. */
export const paints = {
  light: { ...body, outline: "#17201f", shadow: "rgb(40 52 50 / 0.18)" },
  dark: { ...body, outline: "#dfe7e5", shadow: "rgb(0 0 0 / 0.55)" },
};

type Paint = keyof typeof paints.light;
type Attrs = Record<string, string | number> & { fill?: Paint; stroke?: Paint };

// The book is drawn in an oblique projection on a grid of 40 units: the front board is a rectangle, and the spine and
// the top edge recede along `depth`, up and to the left.
const depth = [-5.6, -4.6];
const [x0, y0, x1, y1] = [13.4, 9.4, 33, 36];
const back = (x: number, y: number, f = 1) => [x + depth[0] * f, y + depth[1] * f];
const point = ([x, y]: number[]) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`;
const line = (...points: number[][]) => `M${points.map(point).join("L")}`;
const polygon = (...points: number[][]) => `${line(...points)}Z`;

const outline = polygon(back(x0, y0), back(x1, y0), [x1, y0], [x1, y1], [x0, y1], back(x0, y1));
const spine = polygon([x0, y0], back(x0, y0), back(x0, y1), [x0, y1]);

// Vue's chevron, scaled from the 256 units of the width of its logo.
const v = (x: number, y: number) => [23.7 + ((x - 128) * 12.4) / 256, 16.6 + (y * 12.4) / 256];
const chevron = polygon(v(0, 0), v(51, 0), v(128, 133), v(205, 0), v(256, 0), v(128, 221));

const shapes: [tag: string, attrs: Attrs][] = [
  ["path", { d: outline, fill: "shadow", transform: "translate(2.4 2.2)" }],
  // The spine, hatched like the shaded side of a technical drawing.
  ["path", { d: spine, fill: "spine" }],
  [
    "path",
    {
      d: Array.from({ length: 22 }, (_, i) =>
        line(back(x0, y0 - 0.8 + i * 1.5, 0.12), back(x0, y0 - 4 + i * 1.5, 0.9)),
      ).join(""),
      stroke: "ink",
      "stroke-width": 0.35,
      "stroke-opacity": 0.55,
      "clip-path": "url(#vuesho-mark-spine)",
    },
  ],
  // The top: the edges of the boards, and the pages between them.
  ["path", { d: polygon([x0, y0], [x1, y0], back(x1, y0), back(x0, y0)), fill: "coverShade" }],
  [
    "path",
    {
      d: polygon(
        back(x0, y0, 0.2),
        back(x1 - 1.6, y0, 0.2),
        back(x1 - 1.6, y0, 0.8),
        back(x0, y0, 0.8),
      ),
      fill: "paper",
      stroke: "ink",
      "stroke-width": 0.4,
      "stroke-linejoin": "round",
    },
  ],
  [
    "path",
    {
      d: [0.35, 0.5, 0.65].map((f) => line(back(x0 + 0.6, y0, f), back(x1 - 2.2, y0, f))).join(""),
      stroke: "page",
      "stroke-width": 0.4,
    },
  ],
  // Copper bands around the spine.
  ...[14, 31.4].flatMap((y): [string, Attrs][] => [
    [
      "path",
      {
        d: polygon([x0 + 1.6, y - 1.25], back(x0, y - 1.25), back(x0, y + 1.25), [
          x0 + 1.6,
          y + 1.25,
        ]),
        fill: "copper",
        stroke: "ink",
        "stroke-width": 0.6,
        "stroke-linejoin": "round",
      },
    ],
    [
      "path",
      {
        d: line(back(x0, y - 0.5, 0.85), [x0 + 1.2, y - 0.5]),
        stroke: "copperLit",
        "stroke-width": 0.6,
      },
    ],
  ]),
  // The front board: its bevel, lit at the top and the left and shaded at the bottom and the right, and its patina.
  ["rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 0.6, fill: "cover" }],
  [
    "path",
    {
      d: polygon(
        [x0, y1],
        [x0, y0],
        [x1, y0],
        [x1 - 1.1, y0 + 1.1],
        [x0 + 1.1, y0 + 1.1],
        [x0 + 1.1, y1 - 1.1],
      ),
      fill: "coverLit",
    },
  ],
  [
    "path",
    {
      d: polygon(
        [x1, y0],
        [x1, y1],
        [x0, y1],
        [x0 + 1.1, y1 - 1.1],
        [x1 - 1.1, y1 - 1.1],
        [x1 - 1.1, y0 + 1.1],
      ),
      fill: "coverShade",
    },
  ],
  [
    "rect",
    {
      x: x0 + 1.1,
      y: y0 + 1.1,
      width: x1 - x0 - 2.2,
      height: y1 - y0 - 2.2,
      fill: "coverLit",
      "fill-opacity": 0.5,
      filter: "url(#vuesho-mark-patina)",
    },
  ],
  // Steel corners on the free edge, each with a copper rivet.
  ...[
    [y0, 1],
    [y1, -1],
  ].flatMap(([y, dir]): [string, Attrs][] => [
    [
      "path",
      {
        d: `M${x1} ${y + dir * 6}V${y}H${x1 - 6}Z`,
        fill: "steel",
        stroke: "ink",
        "stroke-width": 0.6,
        "stroke-linejoin": "round",
      },
    ],
    [
      "circle",
      {
        cx: x1 - 1.85,
        cy: y + dir * 1.85,
        r: 0.8,
        fill: "copper",
        stroke: "ink",
        "stroke-width": 0.4,
      },
    ],
  ]),
  // Vue's chevron, inlaid in copper: light on its outer edges, and its inner edges cut into the board.
  ["path", { d: chevron, fill: "copper" }],
  [
    "path",
    {
      d: polygon(v(0, 0), v(128, 221), v(256, 0), v(238, 0), v(128, 190), v(18, 0)),
      fill: "copperLit",
    },
  ],
  [
    "path",
    {
      d: polygon(v(51, 0), v(128, 133), v(205, 0), v(190, 0), v(128, 108), v(66, 0)),
      fill: "copperShade",
    },
  ],
  ["path", { d: chevron, stroke: "ink", "stroke-width": 0.75, "stroke-linejoin": "round" }],
  // The outline of the book, then the edges where its faces meet.
  ["path", { d: outline, stroke: "outline", "stroke-width": 1.7, "stroke-linejoin": "round" }],
  [
    "path",
    {
      d: line(back(x0, y0, 0.78), [x0, y0], [x1 - 0.8, y0]) + line([x0, y0], [x0, y1 - 0.8]),
      stroke: "ink",
      "stroke-width": 0.9,
      "stroke-linejoin": "round",
    },
  ],
];

/**
 * The mark of Vuesho: a hardbound manual in three-quarter view, with Vue's chevron inlaid in copper on its patina
 * cover, copper bands around its spine and riveted steel corners, drawn with the outline and the hatching of a
 * technical illustration.
 *
 * Without `mode`, its outline and shadow are the `--logo-*` variables of `theme.css`, which follow the color mode. The
 * Open Graph images, which have no stylesheet, give a `mode`. `public/favicon.svg`, `favicon.ico` and
 * `apple-touch-icon.png` are this component rendered to files.
 */
export const Mark: FunctionalComponent<{ size?: number; mode?: "light" | "dark" }> = ({
  size = 24,
  mode,
}) => {
  const paint = (name: Paint) =>
    mode
      ? paints[mode][name]
      : name === "outline" || name === "shadow"
        ? `var(--logo-${name})`
        : body[name];
  return h("svg", { viewBox: "0 0 40 40", width: size, height: size, "aria-hidden": "true" }, [
    h("defs", [
      h("clipPath", { id: "vuesho-mark-spine" }, [h("path", { d: spine })]),
      // Light blotches of verdigris: fractal noise, cut to a hard edge.
      h("filter", { id: "vuesho-mark-patina", x: 0, y: 0, width: "100%", height: "100%" }, [
        h("feTurbulence", { type: "fractalNoise", baseFrequency: 0.32, numOctaves: 3, seed: 11 }),
        h("feColorMatrix", {
          type: "matrix",
          values: "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -9 4.6",
        }),
        h("feComposite", { in: "SourceGraphic", operator: "in" }),
      ]),
    ]),
    ...shapes.map(([tag, { fill, stroke, ...attrs }]) =>
      h(tag, { ...attrs, fill: fill ? paint(fill) : "none", stroke: stroke && paint(stroke) }),
    ),
  ]);
};
Mark.props = ["size", "mode"];
