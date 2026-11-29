// The build of fflate for Node.js imports `module` and loads `worker_threads` when it loads, for its asynchronous
// functions. The book uses only synchronous ones, which its build for browsers has without any import.
import { strToU8, zipSync, type Zippable } from "fflate/browser";

export interface BookFile {
  bytes: Uint8Array;
  /** The media type, like `image/png`. */
  type: string;
}

export interface Book {
  /** The identifier of the book, which stays the same across its builds, like `urn:uuid:…`. */
  id: string;
  /** When the book last changed. */
  modified: Date;
  title: string;
  authors: string[];
  description?: string;
  publisher: string;
  /** The language tag of the book, like `en`. */
  lang: string;
  css: string;
  /** The chapters in order, each with its title and its content as XHTML. */
  chapters: { title: string; html: string }[];
  /** The images of the chapters, by the file name the chapters link them with, like `images/0.png`. */
  images: Map<string, BookFile>;
  cover?: BookFile;
}

/** The extension of a file of an image by its type, like `png` for `image/png`. */
export const getImageExtension = (type: string) =>
  type === "image/jpeg"
    ? "jpg"
    : type.slice(type.indexOf("/") + 1).replace(/\+.*$|[^a-z0-9]/gi, "");

/** Escapes a text for XML, in an element or in a quoted attribute. */
export const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A document of XHTML, like a chapter, with the stylesheet of the book. */
const renderXhtml = (lang: string, title: string, body: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${escapeXml(lang)}" lang="${escapeXml(lang)}">
<head>
<meta charset="UTF-8" />
<title>${escapeXml(title)}</title>
<link rel="stylesheet" type="text/css" href="style.css" />
</head>
<body>
${body}
</body>
</html>
`;

// The book has a writer of its own in place of `epub-gen-memory`, which `fumadocs-epub` writes with. That package
// depends on a deprecated one, `lodash.isequal`, through `ow`. It reads files and fetches with the APIs of Node.js,
// `fs/promises` and `node-fetch`, and it renders its templates with `ejs`, which compiles them with `new Function()`,
// which Cloudflare Workers refuse.

/** The file of the chapter at `index` in the book. */
export const getChapterFile = (index: number) => `chapter-${index}.xhtml`;

/**
 * Writes an EPUB 3 book, with the files that `epub-gen-memory` writes for `fumadocs-epub`: a table of contents with the
 * numbered titles of the chapters, its NCX for older readers, each chapter starting with its title, the images, the
 * cover and the stylesheet.
 */
export function writeBook(book: Book): Uint8Array<ArrayBuffer> {
  // EPUB writes the date in seconds.
  const modified = book.modified.toISOString().replace(/\.\d+Z$/, "Z");
  const chapters = book.chapters.map((chapter, i) => ({ ...chapter, file: getChapterFile(i) }));
  const coverFile = book.cover && `cover.${getImageExtension(book.cover.type)}`;
  const tocTitle = "Table of Contents";

  // The package document: the metadata, every file of the book, and the order of reading.
  const manifest = [
    '<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml" />',
    '<item id="toc" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav" />',
    '<item id="css" href="style.css" media-type="text/css" />',
    ...(book.cover
      ? [
          `<item id="image_cover" href="${coverFile}" media-type="${escapeXml(book.cover.type)}" properties="cover-image" />`,
        ]
      : []),
    ...[...book.images].map(
      ([file, image], i) =>
        `<item id="image_${i}" href="${file}" media-type="${escapeXml(image.type)}" />`,
    ),
    ...chapters.map(
      (chapter, i) =>
        `<item id="chapter_${i}" href="${chapter.file}" media-type="application/xhtml+xml" />`,
    ),
  ];

  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="${escapeXml(book.lang)}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="BookId">${book.id}</dc:identifier>
<dc:title>${escapeXml(book.title)}</dc:title>
${book.description ? `<dc:description>${escapeXml(book.description)}</dc:description>\n` : ""}<dc:language>${escapeXml(book.lang)}</dc:language>
${book.authors.map((author) => `<dc:creator>${escapeXml(author)}</dc:creator>`).join("\n")}
<dc:publisher>${escapeXml(book.publisher)}</dc:publisher>
<dc:date>${modified}</dc:date>
<meta property="dcterms:modified">${modified}</meta>
${book.cover ? '<meta name="cover" content="image_cover" />\n' : ""}</metadata>
<manifest>
${manifest.join("\n")}
</manifest>
<spine toc="ncx">
<itemref idref="toc" />
${chapters.map((_, i) => `<itemref idref="chapter_${i}" />`).join("\n")}
</spine>
</package>
`;

  const nav = renderXhtml(
    book.lang,
    book.title,
    `<h1>${tocTitle}</h1>
<nav id="toc" epub:type="toc">
<ol>
${chapters.map((chapter) => `<li><a href="${chapter.file}">${escapeXml(chapter.title)}</a></li>`).join("\n")}
</ol>
</nav>`,
  );

  // The table of contents of EPUB 2, for older readers.
  const ncx = `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head>
<meta name="dtb:uid" content="${book.id}" />
<meta name="dtb:depth" content="1" />
<meta name="dtb:totalPageCount" content="0" />
<meta name="dtb:maxPageNumber" content="0" />
</head>
<docTitle><text>${escapeXml(book.title)}</text></docTitle>
<navMap>
<navPoint id="toc" playOrder="0"><navLabel><text>${tocTitle}</text></navLabel><content src="toc.xhtml" /></navPoint>
${chapters
  .map(
    (chapter, i) =>
      `<navPoint id="chapter_${i}" playOrder="${i + 1}"><navLabel><text>${i + 1}. ${escapeXml(chapter.title)}</text></navLabel><content src="${chapter.file}" /></navPoint>`,
  )
  .join("\n")}
</navMap>
</ncx>
`;

  // `mimetype` comes first and stays uncompressed, so a reader finds the type of the file at its start.
  const files: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml" /></rootfiles></container>\n',
    ),
    "OEBPS/content.opf": strToU8(opf),
    "OEBPS/toc.xhtml": strToU8(nav),
    "OEBPS/toc.ncx": strToU8(ncx),
    "OEBPS/style.css": strToU8(book.css),
  };

  // An image other than SVG is compressed already, so it is stored as it is, which saves the time of compressing it.
  const toZipEntry = ({ bytes, type }: BookFile): Zippable[string] =>
    type === "image/svg+xml" ? bytes : [bytes, { level: 0 }];
  if (book.cover && coverFile) files[`OEBPS/${coverFile}`] = toZipEntry(book.cover);
  for (const [file, image] of book.images) files[`OEBPS/${file}`] = toZipEntry(image);

  for (const chapter of chapters) {
    const body = `<h1>${escapeXml(chapter.title)}</h1>\n${chapter.html}`;
    files[`OEBPS/${chapter.file}`] = strToU8(renderXhtml(book.lang, chapter.title, body));
  }

  // fflate writes the archive into an `ArrayBuffer` of its own, which its type doesn't say. A file of the archive has a
  // date, which fflate writes in the local time of the build, so every file has the first date that ZIP can write, in
  // local time too, and the same book has the same bytes in any build. A reader takes the book's date from `content.opf`.
  return zipSync(files, { mtime: new Date(1980, 0, 1) }) as Uint8Array<ArrayBuffer>;
}
