export interface UrlOptions {
  toSitePath: (url: string) => string | undefined;
  withBase: (path: string) => string;
}

const ABSOLUTE_URL = /^([a-z][a-z\d+.-]*:|[/#?])/i;

export function resolveUrl(value: string, options: UrlOptions, addBase = true): string {
  // The image component of the site takes a URL with its protocol, as `next/image` does.
  if (value.startsWith("//")) return `https:${value}`;
  if (!value || ABSOLUTE_URL.test(value)) return value;

  const file = options.toSitePath(value);
  if (file === undefined) return value;

  return addBase ? options.withBase(file) : file;
}
