// The patterns of the images an optimizer serves, as `remotePatterns` of `next/image` describes them
// (https://nextjs.org/docs/app/api-reference/components/image#remotepatterns).
import { escapeRegExp } from "../routes/paths";

/**
 * The remote images an optimizer serves, by the parts of their URL. A part that is left out matches any value, which
 * lets the optimizer serve images you didn't intend, so name as many parts as you can.
 */
export interface RemotePattern {
  protocol?: "http" | "https";
  /** The host. `*` matches one label and a leading `**` any number, like `"**.example.com"`. */
  hostname: string;
  /** The port, or `""` for a URL without one. */
  port?: string;
  /** The path. `*` matches one segment and a trailing `**` any number, like `"/avatars/**"`. */
  pathname?: string;
  /** The query, like `"?v=2"`, or `""` for a URL without one. */
  search?: string;
}

/**
 * The images of the site an optimizer serves, by the parts of their URL, as `localPatterns` of `next/image`. A part
 * that is left out matches any value.
 */
export interface LocalPattern {
  /** The path with the base path, where `*` matches one segment and `**` at the end any segments, like `"/img/**"`. */
  pathname?: string;
  /** The query, like `"?v=2"`, or `""` for a URL without one. */
  search?: string;
}

/**
 * One label or segment of a glob, where `*` alone matches a whole one and `*` inside one matches any characters but
 * those of `other`.
 */
function toPartSource(part: string, other: string): string {
  if (part === "*") return `[^${other}]+`;
  return part.split("*").map(escapeRegExp).join(`[^${other}]*`);
}

// A label of a host is matched within the URL, so it takes none of the characters that end the host, or the port or
// the user before it, which would let `example.*` take `example.com/evil`.
const LABEL = "./:?#@";

function toHostnameSource(hostname: string): string {
  const labels = hostname.toLowerCase().split(".");
  if (labels.length === 1 && labels[0] === "**") return `[^${LABEL.slice(1)}]+`;
  const any = labels[0] === "**";
  const rest = (any ? labels.slice(1) : labels).map((label) => toPartSource(label, LABEL));

  return (any ? `(?:[^${LABEL}]+\\.)+` : "") + rest.join("\\.");
}

function toPathnameSource(pathname: string): string {
  const segments = pathname.split("/");
  const any = segments.at(-1) === "**";
  const rest = (any ? segments.slice(0, -1) : segments).map((segment) =>
    segment === "**" ? "[^?#]*" : toPartSource(segment, "/?#"),
  );

  return rest.join("/") + (any ? "(?:/[^?#]*)?" : "");
}

/**
 * A regular expression that matches the whole URL of an image that the pattern names, without its fragment, like
 * `remote_images` of Netlify takes.
 */
export function toRemotePatternSource({
  protocol,
  hostname,
  port,
  pathname,
  search,
}: RemotePattern): string {
  // Any port without one, and no port with an empty one.
  let portSource = "(?::\\d+)?";
  if (port === "") portSource = "";
  else if (port !== undefined) portSource = `:${escapeRegExp(port)}`;

  const pathSource = pathname === undefined ? "(?:/[^?#]*)?" : toPathnameSource(pathname);
  const searchSource = search === undefined ? "(?:\\?.*)?" : escapeRegExp(search);

  return `^${protocol ?? "https?"}://${toHostnameSource(hostname)}${portSource}${pathSource}${searchSource}$`;
}

/**
 * A regular expression that matches the path and query of an image of the site that the pattern names, with the base
 * path.
 */
export function toLocalPatternSource({ pathname, search }: LocalPattern): string {
  const pathSource = pathname === undefined ? "/[^?#]*" : toPathnameSource(pathname);
  const searchSource = search === undefined ? "(?:\\?.*)?" : escapeRegExp(search);

  return `^${pathSource}${searchSource}$`;
}

/**
 * The pattern as Vercel's config takes it, whose `hostname` and `pathname` are regular expressions
 * (https://vercel.com/docs/build-output-api/configuration#images), as `writeImagesManifest()` of Next.js writes them.
 */
export function toVercelRemotePattern(pattern: RemotePattern): RemotePattern {
  return {
    ...pattern,
    hostname: `^${toHostnameSource(pattern.hostname)}$`,
    pathname: `^${toPathnameSource(pattern.pathname ?? "**")}$`,
  };
}

/** The pattern as Vercel's config takes it, whose `pathname` is a regular expression. */
export function toVercelLocalPattern(pattern: LocalPattern): LocalPattern {
  return { ...pattern, pathname: `^${toPathnameSource(pattern.pathname ?? "**")}$` };
}
