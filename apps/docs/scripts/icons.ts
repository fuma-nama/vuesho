// Writes the icons of the site from the mark of `src/logo.ts`, with Takumi, which renders the Open Graph images too:
// `public/favicon.svg`, whose ink follows the color mode, `favicon.ico` at 16, 32 and 48 pixels for the clients that
// read no SVG, and `apple-touch-icon.png`, the mark on the brand's paper, since iOS fills a clear icon with black.
//
//   node apps/docs/scripts/icons.ts
import { writeFileSync } from "node:fs";
import { render } from "takumi-js";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { inks, Mark, paper } from "../src/logo.ts";

const output = (name: string) => new URL(`../public/${name}`, import.meta.url);

/** The mark's markup at a size, in the ink of a color mode or, without one, of `--logo-ink`. */
const markup = (size: number, mode?: "light" | "dark") => renderToString(h(Mark, { size, mode }));

// The SVG icon carries its color modes itself: a style in it sets `--logo-ink`, as `theme.css` does on the site.
const style = `<style>svg{--logo-ink:${inks.light}}@media (prefers-color-scheme:dark){svg{--logo-ink:${inks.dark}}}</style>`;
const svg = (await markup(32))
  .replace(/^<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ')
  .replace(/^(<svg[^>]*>)/, `$1${style}`);
writeFileSync(
  output("favicon.svg"),
  `<!-- The mark of src/logo.ts, written by scripts/icons.ts. -->\n${svg}\n`,
);

/** A square PNG of `size` pixels: the mark in the light ink, `share` of its width, over `background`. */
async function png(size: number, share = 1, background = "transparent") {
  const mark = await markup(Math.round(size * share), "light");
  const html = `<div style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; background-color: ${background}">${mark}</div>`;
  return Buffer.from(await render(html, { width: size, height: size, format: "png" }));
}

// An ICO is a header, a directory of 16 bytes per image, then the images, here PNGs.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => png(size)));
const directory = Buffer.alloc(6 + 16 * images.length);
directory.writeUInt16LE(1, 2); // the type: an icon
directory.writeUInt16LE(images.length, 4);
let offset = directory.length;
for (const [i, image] of images.entries()) {
  const entry = 6 + 16 * i;
  directory.writeUInt8(sizes[i]!, entry); // the width
  directory.writeUInt8(sizes[i]!, entry + 1); // the height
  directory.writeUInt16LE(1, entry + 4); // the color planes
  directory.writeUInt16LE(32, entry + 6); // the bits per pixel
  directory.writeUInt32LE(image.length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += image.length;
}
writeFileSync(output("favicon.ico"), Buffer.concat([directory, ...images]));

writeFileSync(output("apple-touch-icon.png"), await png(180, 0.66, paper));
