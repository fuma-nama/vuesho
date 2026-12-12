import type { Box } from "./geometry";

interface RasterSource {
  element: Element;
  box: Box;
  transform?: string;
}

export interface Rasterizer {
  rasterize: (source: RasterSource, width: number, height: number) => Promise<ImageBitmap>;
  hasNewColors: () => boolean;
}

const REFERENCE = /(?:url\(#|href="#)([^)"]+)/g;
const VARIABLE = /var\((--[\w-]+)/g;
const FAMILY = /font-family="([^"]+)"/g;
const RANGE = /U\+([0-9A-F]+)(?:-([0-9A-F]+))?/gi;
const URL_IN_CSS = /url\("?([^")]+)"?\)/g;
const GENERIC_FAMILIES = new Set([
  "serif",
  "sans-serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-serif",
  "ui-sans-serif",
  "ui-monospace",
  "ui-rounded",
  "math",
  "emoji",
  "fangsong",
]);

const unquote = (family: string) => family.trim().replace(/^["']|["']$/g, "");

const familyOf = (face: CSSFontFaceRule) => unquote(face.style.getPropertyValue("font-family"));

function collectFontFaces(): CSSFontFaceRule[] {
  return [...document.styleSheets].flatMap((sheet) => {
    try {
      return [...sheet.cssRules].filter((rule) => rule instanceof CSSFontFaceRule);
    } catch {
      return [];
    }
  });
}

function covers(face: CSSFontFaceRule, text: string) {
  const ranges = [...face.style.getPropertyValue("unicode-range").matchAll(RANGE)].map(
    ([, from, to]) => [parseInt(from, 16), parseInt(to ?? from, 16)],
  );
  if (!ranges.length) return true;
  return [...text].some((char) => {
    const code = char.codePointAt(0)!;
    return ranges.some(([from, to]) => code >= from && code <= to);
  });
}

async function readDataUrl(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`The hero couldn't load ${url} to rasterize its scene: ${response.status}.`);
  }
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function schemeOf(style: CSSStyleDeclaration) {
  const schemes = style.colorScheme.split(" ");
  const preferred = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  return schemes.includes(preferred) ? preferred : schemes.includes("dark") ? "dark" : "light";
}

export function createRasterizer(root: HTMLElement): Rasterizer {
  const serializer = new XMLSerializer();
  const faces = collectFontFaces();
  const loaded = new Map<string, Promise<string>>();
  const used = new Set<string>();
  let colors = "";

  const load = (url: string) => {
    let data = loaded.get(url);
    if (!data) loaded.set(url, (data = readDataUrl(url)));
    return data;
  };

  const readColors = () => {
    const style = getComputedStyle(root);
    return [schemeOf(style), ...[...used].map((name) => style.getPropertyValue(name))].join(";");
  };

  async function inlineFonts(markup: string, text: string) {
    const families = new Set(
      [...markup.matchAll(FAMILY)]
        .flatMap(([, list]) => list.split(",").map(unquote))
        .filter((family) => !GENERIC_FAMILIES.has(family)),
    );
    const missing = [...families].find(
      (family) => !faces.some((face) => familyOf(face) === family),
    );
    if (missing) {
      throw new Error(
        `The hero's scene uses the font "${missing}", which no stylesheet the page can read declares with @font-face.`,
      );
    }

    const rules = faces.filter((face) => families.has(familyOf(face)) && covers(face, text));
    const css = await Promise.all(
      rules.map(async (face) => {
        let rule = face.cssText;
        for (const [, url] of face.cssText.matchAll(URL_IN_CSS)) {
          const data = await load(new URL(url, face.parentStyleSheet?.href ?? location.href).href);
          rule = rule.replace(url, () => data);
        }
        return rule;
      }),
    );
    return css.join("");
  }

  async function inlineImages(markup: string, elements: Element[]) {
    let inlined = markup;
    for (const image of elements.flatMap((el) => [...el.querySelectorAll("image")])) {
      const href = image.getAttribute("href")!;
      const data = await load(new URL(href, location.href).href);
      inlined = inlined.replaceAll(`href="${href}"`, () => `href="${data}"`);
    }
    return inlined;
  }

  async function rasterize(
    { element, box, transform }: RasterSource,
    width: number,
    height: number,
  ) {
    const style = getComputedStyle(root);
    const referenced: Element[] = [];
    const variables = new Map<string, string>();
    const seen = new Set<string>();
    const body = serializer.serializeToString(element);
    const queue = [body];
    while (queue.length) {
      const text = queue.pop()!;
      for (const [, name] of text.matchAll(VARIABLE)) {
        if (variables.has(name)) continue;
        const value = style.getPropertyValue(name);
        variables.set(name, value);
        used.add(name);
        queue.push(value);
      }
      for (const [, id] of text.matchAll(REFERENCE)) {
        if (seen.has(id)) continue;
        seen.add(id);
        const target = document.getElementById(id);
        if (!target) throw new Error(`The hero's scene refers to #${id}, which isn't on the page.`);
        if (element.contains(target)) continue;
        referenced.push(target);
        queue.push(serializer.serializeToString(target));
      }
    }

    const definitions = referenced.filter(
      (target) => !referenced.some((other) => other !== target && other.contains(target)),
    );
    const elements = [element, ...definitions];
    const defs = definitions.map((target) => serializer.serializeToString(target)).join("");
    const group = transform ? `<g transform="${transform}">` : "<g>";
    const markup = await inlineImages(`<defs>${defs}</defs>${group}${body}</g>`, elements);
    const text = elements.map((el) => el.textContent).join("");
    const declarations = [...variables].map(([name, value]) => `${name}: ${value};`).join(" ");
    const head = `<style>${await inlineFonts(markup, text)} svg { color-scheme: ${schemeOf(style)}; ${declarations} }</style>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.w} ${box.h}" width="${width}" height="${height}">${head}${markup}</svg>`;

    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      const image = new Image(width, height);
      image.src = url;
      await image.decode();
      return await createImageBitmap(image);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return {
    async rasterize(source, width, height) {
      const bitmap = await rasterize(source, width, height);
      colors = readColors();
      return bitmap;
    },
    hasNewColors: () => readColors() !== colors,
  };
}
