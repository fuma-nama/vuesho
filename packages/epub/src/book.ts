import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Element, ElementContent, Root } from "hast";
import { fromHtml } from "hast-util-from-html";
import markdownIt from "markdown-it";
import { find, html, svg } from "property-information";
import type { AppShape, Context, Plugin } from "vuesho/config";
import { pageMarkdownSyntax } from "vuesho/markdown";
import { flattenTree } from "vuesho/page-tree";
import type { EpubPluginOptions } from "./plugin";
import { defaultEpubStyles } from "./styles";
import { getChapterFile, escapeXml, getImageExtension, writeBook, type BookFile } from "./writer";
import { VueshoError } from "vuesho/config";

/**
 * The attributes a chapter keeps, which EPUB's XHTML accepts: those that `epub-gen-memory` keeps for `fumadocs-epub`,
 * without the event handlers, which a book runs only when it declares scripts. A component of a page, like
 * `<Tabs :items="…">`, loses the attributes of Vue's template syntax.
 */
const ALLOWED_ATTRIBUTES = new Set([
  "about",
  "accesskey",
  "alt",
  "checked",
  "class",
  "colspan",
  "content",
  "contenteditable",
  "datatype",
  "dir",
  "disabled",
  "draggable",
  "epub:prefix",
  "epub:type",
  "hidden",
  "href",
  "hreflang",
  "id",
  "inlist",
  "itemid",
  "itemref",
  "itemscope",
  "itemtype",
  "lang",
  "media",
  "prefix",
  "property",
  "rel",
  "resource",
  "rev",
  "role",
  "rowspan",
  "spellcheck",
  "src",
  "start",
  "style",
  "tabindex",
  "target",
  "title",
  "type",
  "typeof",
  "vocab",
  "xml:lang",
]);

let md: ReturnType<typeof markdownIt> | undefined;

/** The void elements of HTML, which XHTML closes as `<br/>`. */
const VOID_ELEMENTS = new Set(
  "area base br col embed hr img input link meta param source track wbr".split(" "),
);

/**
 * Writes a tree as XHTML, the markup of a book, with its text in UTF-8, and only the attributes of `ALLOWED_ATTRIBUTES` and
 * `aria-*`. An attribute without a value is written with its name as its value, and comments are left out, since XML
 * needs both.
 */
function toXhtml(nodes: readonly ElementContent[], schema = html): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") out += escapeXml(node.value);
    if (node.type !== "element") continue;

    const space = node.tagName === "svg" ? svg : schema;
    out += `<${node.tagName}`;

    for (const [key, value] of Object.entries(node.properties)) {
      if (value === undefined || value === null || value === false) continue;

      const info = find(space, key);
      if (!ALLOWED_ATTRIBUTES.has(info.attribute) && !info.attribute.startsWith("aria-")) continue;

      let text: string;
      if (Array.isArray(value)) text = value.join(info.commaSeparated ? ", " : " ");
      else if (value === true) text = info.attribute;
      else text = String(value);
      out += ` ${info.attribute}="${escapeXml(text)}"`;
    }

    if (space === html && VOID_ELEMENTS.has(node.tagName)) out += "/>";
    else out += `>${toXhtml(node.children, space)}</${node.tagName}>`;
  }

  return out;
}

/** The media type of an image by the extension of its file. */
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  svg: "image/svg+xml",
};

/** The files of the build, which a `build` hook reads. */
type BuildFiles = Parameters<NonNullable<Plugin["build"]>>[0]["files"];

/**
 * Reads an image at `at`, or gives why it can't, for which the book leaves the image out: a file of the build by its
 * path with the base path, a `data:` URL, or a URL of HTTP, which the build fetches. The book is a public file, so it
 * holds no other file, like one of the disk that a `file:` URL names.
 */
async function readImage(
  at: string,
  findFile: (at: string) => BuildFiles[number] | undefined,
): Promise<BookFile | string> {
  const data = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(at);
  if (data) {
    const [, type = "", base64, value = ""] = data;
    if (!type.startsWith("image/")) return `the data URL has the type "${type}"`;

    const bytes = base64
      ? Uint8Array.from(atob(value), (char) => char.charCodeAt(0))
      : new TextEncoder().encode(decodeURIComponent(value));
    return { bytes, type };
  }

  // Another site's response is an image only by its type, so a URL that the content names puts no other response in
  // the book.
  if (/^https?:/i.test(at)) {
    let response: Response;
    try {
      response = await fetch(at);
    } catch (error) {
      return `it can't be read: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (!response.ok) return `it answers ${response.status}`;

    const type = response.headers.get("Content-Type")?.split(";")[0]!.trim().toLowerCase();
    if (!type?.startsWith("image/")) return "it isn't an image";

    return { bytes: new Uint8Array(await response.arrayBuffer()), type };
  }

  if (!at.startsWith("/")) {
    return "a book holds only the files of the site's build and the images of URLs of HTTP and of data";
  }

  const file = findFile(at);
  if (!file) return "it is no file of the build";

  const type = IMAGE_TYPES[path.extname(file.file).slice(1).toLowerCase()];
  if (!type) return "it isn't an image";

  return { bytes: await file.bytes(), type };
}

/** The namespace of the identifiers of books, a UUID of this package. */
const BOOK_NAMESPACE = "77d8c21e-e252-466e-879b-07b9ec5665e0";

/** A UUID of version 5 (RFC 9562, section 5.5), the SHA-1 hash of a name in a namespace, so a name has one UUID. */
function createNameUuid(namespace: string, name: string): string {
  const hash = createHash("sha1")
    .update(Buffer.from(namespace.replaceAll("-", ""), "hex"))
    .update(name)
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.toString("hex");

  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * When the book last changed: `SOURCE_DATE_EPOCH`, the time that a reproducible build gives its tools
 * (https://reproducible-builds.org/specs/source-date-epoch/), or else the last change of its pages, or else the time
 * of the build, since a book of EPUB has a date.
 */
function getBookDate(pageDates: (string | undefined)[]): Date {
  const epoch = process.env.SOURCE_DATE_EPOCH;
  if (epoch !== undefined) {
    if (!/^\d+$/.test(epoch)) {
      throw new VueshoError(
        `\`SOURCE_DATE_EPOCH\` is "${epoch}", which the book reads as the seconds since 1970, like "1700000000": fix it or unset it.`,
      );
    }
    return new Date(Number(epoch) * 1000);
  }

  let latest: number | undefined;
  for (const date of pageDates) {
    if (date === undefined) continue;
    const time = Date.parse(date);
    latest = latest === undefined ? time : Math.max(latest, time);
  }

  return new Date(latest ?? Date.now());
}

/**
 * The book of the default language, as `fumadocs-epub` makes it: each page with text and without `noindex` is a chapter,
 * in the order of the page tree, then of `fallback` of the tree, which holds the pages that the meta files leave out.
 */
export async function makeBook<C extends AppShape>(
  ctx: Context<C>,
  options: EpubPluginOptions<C>,
  files: BuildFiles,
  place: string,
): Promise<Uint8Array<ArrayBuffer>> {
  // A file of the build by its URL's path with the base path, without the query, as a host serves it.
  const byPath = new Map(files.map((file) => [`/${file.file}`, file]));
  const findFile = (at: string) => {
    const pathname = at.split(/[?#]/, 1)[0]!;
    if (!pathname.startsWith(ctx.base)) return;

    try {
      return byPath.get(decodeURIComponent(pathname.slice(ctx.base.length - 1)));
    } catch {
      // A malformed escape names no file.
      return;
    }
  };

  const site = ctx.getSite(ctx.defaultLanguage);
  const title = options.title ?? site.name;
  if (title === undefined) {
    throw new VueshoError(
      "The book has no title: give `title` to `epubPlugin()`, or `site.name` to the config.",
    );
  }

  const tree = ctx.getPageTree();
  const items = [...flattenTree(tree.children), ...flattenTree(tree.fallback?.children ?? [])];
  const pages: C["page"][] = [];
  for (const item of items) {
    const page = item.external ? undefined : ctx.getPage(item.url);
    if (!page) continue;

    const lang = page.locale ?? ctx.defaultLanguage;
    if (options.filter?.({ page, path: page.url, lang }) ?? true) pages.push(page);
  }

  const read = await Promise.all(
    pages.map(async (page) => {
      const { title, noindex, lastModified } = await ctx.getPageData(page);
      if (noindex) return;

      const markdown = await ctx.getPageText(page);
      if (!markdown) return;

      // The tree of the chapter, as `fumadocs-epub` makes it: the HTML of the Markdown, with the tags it has, like those
      // of components, which keep their content. The HTML is parsed as a browser parses it. The book replaces the `src`
      // of its images with its own files, and its links lead to the chapters of the pages they name.
      const root = fromHtml(
        (md ??= markdownIt({ html: true, linkify: true }).use(pageMarkdownSyntax)).render(markdown),
        {
          fragment: true,
        },
      );
      const found: { image: Element; parent: Element | Root }[] = [];
      const links: Element[] = [];
      const visit = (parent: Element | Root) => {
        for (const node of parent.children) {
          if (node.type !== "element") continue;
          if (node.tagName === "img") found.push({ image: node, parent });
          if (node.tagName === "a") links.push(node);
          visit(node);
        }
      };
      visit(root);

      const images = found.map(({ image, parent }) => {
        const src = String(image.properties.src ?? "");
        // Where the image is: its URL, or a path of the site, where a relative one starts from the URL of the page.
        if (src.startsWith("//")) return { image, parent, src, at: `https:${src}` };
        if (/^[a-z][a-z\d+.-]*:/i.test(src)) return { image, parent, src, at: src };

        const { pathname, search } = new URL(src, `http://localhost${ctx.addBasePath(page.url)}`);
        return { image, parent, src, at: pathname + search };
      });

      return {
        page,
        title: title ?? page.slugs.at(-1) ?? "Untitled",
        lastModified,
        root,
        links,
        images,
      };
    }),
  );
  const chapters = read.filter((chapter) => chapter !== undefined);

  // A link to a page of the book leads to its chapter, so the reader stays in the book. The Markdown of a page links a
  // page by its path with the base path, with a slash at its end when `trailingSlash` adds one.
  const trimTrailingSlash = (url: string) => (url.length > 1 ? url.replace(/\/$/, "") : url);
  const chapterAt = new Map(
    chapters.map(({ page }, i) => [
      trimTrailingSlash(ctx.addBasePath(page.url)),
      getChapterFile(i),
    ]),
  );

  for (const { page, links } of chapters) {
    for (const link of links) {
      const href = String(link.properties.href ?? "");
      if (href.startsWith("#") || href.startsWith("//") || /^[a-z][a-z\d+.-]*:/i.test(href)) {
        continue;
      }

      const { pathname, hash } = new URL(href, `http://localhost${ctx.addBasePath(page.url)}`);
      const file = chapterAt.get(trimTrailingSlash(pathname));
      if (file) link.properties.href = file + hash;
    }
  }

  // Each image is read once, and all of them at once, while the book names them in the order of the chapters.
  const locations = new Set<string>();
  for (const { images } of chapters) {
    for (const { at } of images) locations.add(at);
  }
  const listed = [...locations];
  const results = await Promise.all(listed.map((at) => readImage(at, findFile)));
  const reads = new Map(listed.map((at, i) => [at, results[i]!]));

  const bookImages = new Map<string, BookFile>();
  const names = new Map<string, string>();
  for (const { page, images } of chapters) {
    for (const { image, parent, src, at } of images) {
      const read = reads.get(at)!;
      if (typeof read === "string") {
        console.warn(
          `[@vuesho/epub] The image "${src}" of "${page.url}" is left out of the book: ${read}.`,
        );
        parent.children.splice(parent.children.indexOf(image), 1);
        continue;
      }

      let name = names.get(at);
      if (!name) {
        name = `images/${names.size}.${getImageExtension(read.type)}`;
        names.set(at, name);
        bookImages.set(name, read);
      }

      image.properties.src = name;
      image.properties.alt ??= "";
    }
  }

  // The cover, which fails the book when it can't be read or isn't an image: a file of the build, a URL, or a file of
  // the project, which the site's own option names.
  let cover: BookFile | undefined;
  if (options.cover !== undefined) {
    const own = options.cover;
    let image: BookFile | string;
    if (own.startsWith("/")) image = await readImage(ctx.addBasePath(own), findFile);
    else if (/^https?:/i.test(own)) image = await readImage(own, findFile);
    else {
      const type = IMAGE_TYPES[path.extname(own).slice(1).toLowerCase()];
      image = type
        ? await readFile(path.resolve(own)).then(
            (bytes) => ({ bytes: new Uint8Array(bytes), type }),
            (error: unknown) =>
              `it can't be read: ${error instanceof Error ? error.message : String(error)}`,
          )
        : "it isn't an image";
    }

    if (typeof image === "string") {
      throw new VueshoError(`The cover "${own}" of the book can't be read: ${image}.`);
    }
    cover = image;
  }

  const author = options.author ?? "anonymous";
  return writeBook({
    // The site, the place of the book and its title name the book, so its builds share the identifier, which e-readers
    // tell books apart by.
    id: `urn:uuid:${createNameUuid(BOOK_NAMESPACE, [ctx.site.baseUrl ?? "", place, title].join("\n"))}`,
    modified: getBookDate(chapters.map((chapter) => chapter.lastModified)),
    title,
    authors: Array.isArray(author) ? author : [author],
    description: options.description,
    publisher: options.publisher ?? "anonymous",
    lang: site.lang,
    css: options.css ?? defaultEpubStyles,
    chapters: chapters.map(({ title, root }) => ({
      title,
      html: toXhtml(root.children as ElementContent[]),
    })),
    images: bookImages,
    cover,
  });
}
