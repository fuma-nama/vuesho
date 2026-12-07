import { h, type FunctionalComponent } from "vue";

export const inks = { light: "#0f7a52", dark: "#e3ebe6" };
export const paper = "#f2f2ee";
const wood = "#41b883";

const round = (n: number) => Math.round(n * 100) / 100;

const viewBoxSize = 32;
const pencilWidth = 14;
const left = viewBoxSize / 2 - pencilWidth / 2;
const tip = 26.5;

const vueLogo = {
  width: 256,
  middle: 128,
  tipY: 221,
  innerLeft: 51,
  innerRight: 205,
  innerTipY: 133,
};
const leadShareOfPoint = 0.26;
const scale = pencilWidth / vueLogo.width;
const top = tip - vueLogo.tipY * scale;
const at = (x: number, y: number) => `${round(left + x * scale)} ${round(top + y * scale)}`;
const leadY = vueLogo.tipY * (1 - leadShareOfPoint);
const leadHalf = vueLogo.middle * leadShareOfPoint;

const body = `M${left} 2H${left + pencilWidth}V${round(top)}H${round(left + vueLogo.innerRight * scale)}L${at(vueLogo.middle, vueLogo.innerTipY)}L${at(vueLogo.innerLeft, 0)}H${left}Z`;
const chevron = `M${at(0, 0)}L${at(vueLogo.innerLeft, 0)}L${at(vueLogo.middle, vueLogo.innerTipY)}L${at(vueLogo.innerRight, 0)}L${at(vueLogo.width, 0)}L${at(vueLogo.middle + leadHalf, leadY)}H${round(left + (vueLogo.middle - leadHalf) * scale)}Z`;
const lead = `M${at(vueLogo.middle - leadHalf, leadY)}H${round(left + (vueLogo.middle + leadHalf) * scale)}L${at(vueLogo.middle, vueLogo.tipY)}Z`;

export const Mark: FunctionalComponent<{ size?: number; mode?: "light" | "dark" }> = ({
  size = 24,
  mode,
}) => {
  const ink = mode ? inks[mode] : "var(--logo-ink)";
  return h(
    "svg",
    {
      viewBox: `0 0 ${viewBoxSize} ${viewBoxSize}`,
      width: size,
      height: size,
      "aria-hidden": "true",
    },
    [
      h("path", { d: body, fill: ink }),
      h("path", { d: chevron, fill: wood }),
      h("path", { d: lead, fill: ink }),
      h("rect", { x: 2, y: tip - 1.4, width: 14, height: 2.8, rx: 1.4, fill: ink }),
      h("rect", {
        x: 16,
        y: tip - 1,
        width: 14,
        height: 2,
        rx: 1,
        fill: ink,
        "fill-opacity": 0.35,
      }),
    ],
  );
};
Mark.props = ["size", "mode"];
