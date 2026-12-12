export type ColorMode = "light" | "dark";

export const COLOR_MODES: ColorMode[] = ["light", "dark"];

export const otherMode = (mode: ColorMode): ColorMode => (mode === "dark" ? "light" : "dark");

export const shownIn = (mode: ColorMode) => ({ style: `display: var(--in-${mode})` });

export const lightDark = (colors: Record<ColorMode, string>) =>
  `light-dark(${colors.light}, ${colors.dark})`;

export const colorModeOf = (element: Element): ColorMode =>
  getComputedStyle(element).getPropertyValue("--in-dark").trim() === "none" ? "light" : "dark";
