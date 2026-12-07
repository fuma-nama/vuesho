import { writeFileSync } from "node:fs";
import { render } from "takumi-js";
import { h } from "vue";
import { renderToString } from "vue/server-renderer";
import { inks, Mark, paper } from "../src/logo.ts";

const output = (name: string) => new URL(`../public/${name}`, import.meta.url);

const markup = (size: number, mode?: "light" | "dark") => renderToString(h(Mark, { size, mode }));

const style = `<style>svg{--logo-ink:${inks.light}}@media (prefers-color-scheme:dark){svg{--logo-ink:${inks.dark}}}</style>`;
const svg = (await markup(32))
  .replace(/^<svg /, '<svg xmlns="http://www.w3.org/2000/svg" ')
  .replace(/^(<svg[^>]*>)/, `$1${style}`);
writeFileSync(
  output("favicon.svg"),
  `<!-- The mark of src/logo.ts, written by scripts/icons.ts. -->\n${svg}\n`,
);

async function png(size: number, markShare = 1, background = "transparent") {
  const mark = await markup(Math.round(size * markShare), "light");
  const html = `<div style="display: flex; align-items: center; justify-content: center; width: 100%; height: 100%; background-color: ${background}">${mark}</div>`;
  return Buffer.from(await render(html, { width: size, height: size, format: "png" }));
}

const icoHeaderSize = 6;
const icoEntrySize = 16;
const icoTypeIcon = 1;
const colorPlanes = 1;
const bitsPerPixel = 32;

const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => png(size)));
const directory = Buffer.alloc(icoHeaderSize + icoEntrySize * images.length);
directory.writeUInt16LE(icoTypeIcon, 2);
directory.writeUInt16LE(images.length, 4);
let imageOffset = directory.length;
for (const [i, image] of images.entries()) {
  const entry = icoHeaderSize + icoEntrySize * i;
  const width = sizes[i]!;
  const height = width;
  directory.writeUInt8(width, entry);
  directory.writeUInt8(height, entry + 1);
  directory.writeUInt16LE(colorPlanes, entry + 4);
  directory.writeUInt16LE(bitsPerPixel, entry + 6);
  directory.writeUInt32LE(image.length, entry + 8);
  directory.writeUInt32LE(imageOffset, entry + 12);
  imageOffset += image.length;
}
writeFileSync(output("favicon.ico"), Buffer.concat([directory, ...images]));

// iOS fills a transparent touch icon with black.
writeFileSync(output("apple-touch-icon.png"), await png(180, 0.66, paper));
