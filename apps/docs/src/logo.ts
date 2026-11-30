import { h, type FunctionalComponent } from "vue";

/**
 * The ink of the mark in each color mode: a deep green on a light page and a pale one on a dark page. Its bare wood is
 * Vue's green in both. `theme.css` sets `--logo-ink` to the ink of the current mode.
 */
export const inks = { light: "#0f7a52", dark: "#e3ebe6" };
/** The paper the brand prints on, under the Open Graph images and the touch icon. */
export const paper = "#f2f2ee";
const wood = "#41b883";

const round = (n: number) => Math.round(n * 100) / 100;

// The pencil stands on its tip on a grid of 32 units, 14 units wide. Its point is Vue's chevron, scaled from the 256
// units of the width of Vue's logo: the chevron is the bare wood, and the lead below it is the last 26% of the point.
const width = 14;
const left = 16 - width / 2;
const tip = 26.5;
const scale = width / 256;
const top = tip - 221 * scale;
const at = (x: number, y: number) => `${round(left + x * scale)} ${round(top + y * scale)}`;
const leadY = 221 * (1 - 0.26);
const leadHalf = 128 * 0.26;

const body = `M${left} 2H${left + width}V${round(top)}H${round(left + 205 * scale)}L${at(128, 133)}L${at(51, 0)}H${left}Z`;
const chevron = `M${at(0, 0)}L${at(51, 0)}L${at(128, 133)}L${at(205, 0)}L${at(256, 0)}L${at(128 + leadHalf, leadY)}H${round(left + (128 - leadHalf) * scale)}Z`;
const lead = `M${at(128 - leadHalf, leadY)}H${round(left + (128 + leadHalf) * scale)}L${at(128, 221)}Z`;

/**
 * The mark of Vuesho: a pencil standing on its tip, whose bare wood is Vue's chevron, and the line it writes, solid
 * behind the tip and faint ahead of it.
 *
 * Without `mode`, its ink is the `--logo-ink` variable of `theme.css`, which follows the color mode. The Open Graph
 * images, which have no stylesheet, give a `mode`. `public/favicon.svg`, `favicon.ico` and `apple-touch-icon.png` are
 * this mark, rendered to files by `scripts/icons.ts`.
 */
export const Mark: FunctionalComponent<{ size?: number; mode?: "light" | "dark" }> = ({
  size = 24,
  mode,
}) => {
  const ink = mode ? inks[mode] : "var(--logo-ink)";
  return h("svg", { viewBox: "0 0 32 32", width: size, height: size, "aria-hidden": "true" }, [
    h("path", { d: body, fill: ink }),
    h("path", { d: chevron, fill: wood }),
    h("path", { d: lead, fill: ink }),
    h("rect", { x: 2, y: tip - 1.4, width: 14, height: 2.8, rx: 1.4, fill: ink }),
    h("rect", { x: 16, y: tip - 1, width: 14, height: 2, rx: 1, fill: ink, "fill-opacity": 0.35 }),
  ]);
};
Mark.props = ["size", "mode"];
