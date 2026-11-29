import { expect, test } from "vitest";
import type { MintlifyDocsJson } from "../src/docs-json";
import { pickForeground, renderThemeCss } from "../src/head";
import { resolveParts } from "../src/parts";

const docsWith = (overrides: Partial<MintlifyDocsJson>): MintlifyDocsJson => ({
  name: "Test",
  colors: { primary: "#16A34A" },
  navigation: { pages: [] },
  ...overrides,
});
const css = (overrides: Partial<MintlifyDocsJson>) =>
  renderThemeCss(docsWith(overrides), (path) => `/base${path}`);

test("the text on a color is white on a dark color and black on a light one", () => {
  expect(pickForeground("#000000")).toBe("#ffffff");
  expect(pickForeground("#16A34A")).toBe("#ffffff");
  expect(pickForeground("#ffffff")).toBe("#0a0a0a");
  expect(pickForeground("#fff")).toBe("#0a0a0a");
});

test("`colors.primary` and `colors.light` are the primary color in light and dark mode", () => {
  expect(css({ colors: { primary: "#16A34A", light: "#4ADE80" } })).toContain(
    ".dark{--color-fd-primary: #4ADE80;",
  );
  expect(css({})).toContain(".dark{--color-fd-primary: #16A34A;");
});

test("`background` and `fonts` are CSS, with the base path on their files", () => {
  const background = css({
    background: {
      color: { light: "#ffffff", dark: "#000000" },
      image: { light: "/bg-light.png", dark: "/bg-dark.png" },
    },
  });
  expect(background).toContain("--color-fd-background: #ffffff;");
  expect(background).toContain('body{background-image:url("/base/bg-light.png")');
  expect(background).toContain('.dark body{background-image:url("/base/bg-dark.png")');
  const fonts = css({
    fonts: { body: { family: "Custom", source: "/fonts/custom.woff2", format: "woff2" } },
  });
  expect(fonts).toContain(
    '@font-face{font-family:"Custom";src:url("/base/fonts/custom.woff2") format("woff2")',
  );
  expect(css({ fonts: { family: "Inter", weight: 500 } })).toContain(
    'h1,h2,h3,h4,h5,h6{font-family:"Inter"',
  );
});

test("the banner takes the colors of its type, or the primary color, with the text readable on each", () => {
  const docs = docsWith({ banner: { content: "hi", type: "warning" } });
  expect(resolveParts(docs, undefined, { banner: true, footer: true }).banner?.colors).toEqual({
    light: { background: "#d97706", text: "#ffffff" },
    dark: { background: "#d97706", text: "#ffffff" },
  });
  const own = resolveParts(
    docsWith({}),
    { language: "fr", banner: { content: "salut", color: { light: "#ffffff", dark: "#000000" } } },
    { banner: true, footer: true },
  );
  expect(own.banner?.colors).toEqual({
    light: { background: "#ffffff", text: "#0a0a0a" },
    dark: { background: "#000000", text: "#ffffff" },
  });
  expect(resolveParts(docs, undefined, { banner: false, footer: true })).toEqual({});
});
