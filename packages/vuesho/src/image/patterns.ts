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

function toPartSource(part: string, other: string): string {
  if (part === "*") return `[^${other}]+`;
  return part.split("*").map(escapeRegExp).join(`[^${other}]*`);
}

// Otherwise `example.*` would match `example.com/evil`.
const NOT_IN_HOST_LABEL = "./:?#@";

function toHostnameSource(hostname: string): string {
  const labels = hostname.toLowerCase().split(".");
  if (labels.length === 1 && labels[0] === "**") return `[^${NOT_IN_HOST_LABEL.slice(1)}]+`;
  const any = labels[0] === "**";
  const rest = (any ? labels.slice(1) : labels).map((label) =>
    toPartSource(label, NOT_IN_HOST_LABEL),
  );

  return (any ? `(?:[^${NOT_IN_HOST_LABEL}]+\\.)+` : "") + rest.join("\\.");
}

function toPathnameSource(pathname: string): string {
  const segments = pathname.split("/");
  const any = segments.at(-1) === "**";
  const rest = (any ? segments.slice(0, -1) : segments).map((segment) =>
    segment === "**" ? "[^?#]*" : toPartSource(segment, "/?#"),
  );

  return rest.join("/") + (any ? "(?:/[^?#]*)?" : "");
}

export function toRemotePatternSource({
  protocol,
  hostname,
  port,
  pathname,
  search,
}: RemotePattern): string {
  let portSource = "(?::\\d+)?";
  if (port === "") portSource = "";
  else if (port !== undefined) portSource = `:${escapeRegExp(port)}`;

  const pathSource = pathname === undefined ? "(?:/[^?#]*)?" : toPathnameSource(pathname);
  const searchSource = search === undefined ? "(?:\\?.*)?" : escapeRegExp(search);

  return `^${protocol ?? "https?"}://${toHostnameSource(hostname)}${portSource}${pathSource}${searchSource}$`;
}

export function toLocalPatternSource({ pathname, search }: LocalPattern): string {
  const pathSource = pathname === undefined ? "/[^?#]*" : toPathnameSource(pathname);
  const searchSource = search === undefined ? "(?:\\?.*)?" : escapeRegExp(search);

  return `^${pathSource}${searchSource}$`;
}

export function toVercelRemotePattern(pattern: RemotePattern): RemotePattern {
  return {
    ...pattern,
    hostname: `^${toHostnameSource(pattern.hostname)}$`,
    pathname: `^${toPathnameSource(pattern.pathname ?? "**")}$`,
  };
}

export function toVercelLocalPattern(pattern: LocalPattern): LocalPattern {
  return { ...pattern, pathname: `^${toPathnameSource(pattern.pathname ?? "**")}$` };
}
