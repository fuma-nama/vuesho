/** How the content of a page links to its files. */
export interface UrlOptions {
  /**
   * The path of the site of a relative URL of the content, like the route that serves an image of the folder, or
   * `undefined` to keep the URL as it is written.
   */
  file: (url: string) => string | undefined;
  /** Adds the base path to a path of the site. */
  withBase: (path: string) => string;
}

/** A URL with a scheme, a path from the root, a hash or a query keeps its target. */
const ABSOLUTE_URL = /^([a-z][a-z\d+.-]*:|[/#?])/i;

/**
 * The URL of a URL of the content. A relative URL of a file of the folder leads to its route, with the base path unless
 * `base` is `false`, for a link that the link component of the site renders, which adds it. A URL that starts with `//`
 * gets `https:`, since the image component of the site takes a URL with its protocol, as `next/image` does, and a page
 * served over HTTPS requests it over HTTPS anyway. Any other URL stays as it is written.
 */
export function resolveUrl(value: string, options: UrlOptions, base = true): string {
  if (value.startsWith("//")) return `https:${value}`;
  if (!value || ABSOLUTE_URL.test(value)) return value;

  const file = options.file(value);
  if (file === undefined) return value;

  return base ? options.withBase(file) : file;
}
