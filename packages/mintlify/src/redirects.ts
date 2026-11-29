import type { MintlifyRedirect } from "./docs-json";
import { VueshoError } from "vuesho/config";

// The patterns of the paths of `redirects` in `docs.json` (https://www.mintlify.com/docs/create/redirects): `:slug`
// matches one segment, `:slug*` the rest of the path, zero or more segments, which only the last segment can be, and
// a segment that ends with `*`, like `concepts-*`, a segment that starts with the text before it. A source has one
// wildcard at most, and every other character matches literally.

interface Segment {
  type: "text" | "param" | "rest" | "partial";
  /** The text of the segment, the name of its param, or the text before the `*` of a partial wildcard. */
  value: string;
}

/** A redirect of `docs.json`, with the segments of its source. */
export interface Redirect {
  source: string;
  segments: Segment[];
  destination: string;
  permanent: boolean;
}

/** Parses the source of each redirect, failing at a second wildcard and at a `:rest*` before the last segment. */
export function parseRedirects(redirects: MintlifyRedirect[]): Redirect[] {
  return redirects.map(({ source, destination, permanent }) => {
    const parts = source.split("/").filter((part) => part.length > 0);
    if (parts.filter((part) => part.endsWith("*")).length > 1) {
      throw new VueshoError(
        `The redirect of "${source}" in docs.json has more than one wildcard, which Mintlify skips: keep one.`,
      );
    }
    const segments = parts.map((part, i): Segment => {
      const param = /^:(\w+)(\*)?$/.exec(part);
      if (!param) {
        return part.endsWith("*")
          ? { type: "partial", value: part.slice(0, -1) }
          : { type: "text", value: part };
      }
      if (!param[2]) return { type: "param", value: param[1]! };

      if (i !== parts.length - 1) {
        throw new VueshoError(
          `The redirect of "${source}" in docs.json has \`${part}\` before its last segment, where it matches nothing: move it to the end.`,
        );
      }
      return { type: "rest", value: param[1]! };
    });

    return { source, segments, destination, permanent: permanent !== false };
  });
}

/** How Mintlify ranks the redirects that match a path: an exact source, then a partial wildcard, then another. */
function rankOf({ segments }: Redirect): number {
  let rank = 0;

  for (const { type } of segments) {
    if (type === "partial") return 1;
    if (type !== "text") rank = 2;
  }

  return rank;
}

/**
 * The destination of a path, from the redirect that Mintlify picks among those that match it, and whether the redirect
 * is permanent: the first of the best rank, in the order of the list.
 */
export function createRedirects(
  redirects: Redirect[],
): (path: string) => { destination: string; permanent: boolean } | undefined {
  // `toSorted()` keeps the order of the list within a rank.
  const ranked = redirects.toSorted((a, b) => rankOf(a) - rankOf(b));

  return (path) => {
    const segments = path.split("/").filter((segment) => segment.length > 0);

    for (const { segments: pattern, destination, permanent } of ranked) {
      // The segments of each param of the pattern in the path, which matches the pattern whole or up to its rest, and
      // the rest of the segment of a partial wildcard.
      const params = new Map<string, string[]>();
      let partial = "";
      let matches = segments.length === pattern.length;

      for (const [i, part] of pattern.entries()) {
        if (part.type === "rest") {
          params.set(part.value, segments.slice(i));
          matches = true;
          break;
        }

        const segment = segments[i];
        if (
          segment === undefined ||
          (part.type === "text" && segment !== part.value) ||
          (part.type === "partial" && !segment.startsWith(part.value))
        ) {
          matches = false;
          break;
        }

        if (part.type === "param") params.set(part.value, [segment]);
        if (part.type === "partial") partial = segment.slice(part.value.length);
      }

      if (!matches) continue;

      // A `*` of the destination that follows no param takes what the partial wildcard matched.
      const out = destination.replace(/:(\w+)\*?|\*/g, (match, name?: string) =>
        name === undefined ? partial : (params.get(name)?.join("/") ?? ""),
      );
      // An empty rest leaves a slash at the end.
      return {
        destination: out.length > 1 && out.endsWith("/") ? out.slice(0, -1) : out,
        permanent,
      };
    }
  };
}

/** Whether two patterns of `redirects` match a path in common. */
function hasOverlap(a: Segment[], b: Segment[]): boolean {
  const [x, ...xs] = a;
  const [y, ...ys] = b;
  if (x?.type === "rest" || y?.type === "rest") return true;
  if (x === undefined || y === undefined) return x === y;
  if (x.type === "text" && y.type === "text" && x.value !== y.value) return false;
  // A partial wildcard matches the segments that start with its text.
  const [partial, other] = x.type === "partial" ? [x, y] : [y, x];
  if (
    partial.type === "partial" &&
    (other.type === "text" || other.type === "partial") &&
    !other.value.startsWith(partial.value) &&
    !(other.type === "partial" && partial.value.startsWith(other.value))
  ) {
    return false;
  }
  return hasOverlap(xs, ys);
}

/**
 * The redirects as route rules of Nitro, which a host applies before the site's server, and the others, which the
 * middleware applies: a `:param` or a partial wildcard, which a rule can't express, and a redirect that matches a path
 * another one matches, where a rule would win by being the most specific, while Mintlify ranks them its own way.
 */
export function redirectRules(redirects: Redirect[]): {
  rules: Record<string, { redirect: { to: string; status: 307 | 308 } }>;
  others: Redirect[];
} {
  const rules: Record<string, { redirect: { to: string; status: 307 | 308 } }> = {};
  const others: Redirect[] = [];

  for (const redirect of redirects) {
    // The route rule of Nitro that does what the redirect does, when one can: an exact path, or a rest moved as a
    // whole.
    const { segments, destination } = redirect;
    const last = segments.at(-1);
    const rest = last?.type === "rest" ? last : undefined;
    const prefix = rest ? segments.slice(0, -1) : segments;
    const path = prefix.map((segment) => `/${segment.value}`).join("");
    let rule: [string, string] | undefined;

    if (prefix.every((segment) => segment.type === "text")) {
      if (!rest) {
        if (!destination.includes(":") || URL.canParse(destination))
          rule = [path || "/", destination];
      } else {
        // `:rest*` at the end of both, as `/**` of a rule, whose target gets the rest of the path.
        const target = /^(.*?)\/?:(\w+)\*$/.exec(destination);
        if (target?.[2] === rest.value && !/:\w/.test(target[1]!.replace(/^\w+:\/\//, ""))) {
          rule = [`${path}/**`, `${target[1]}/**`];
        }
      }
    }

    const alone = redirects.every(
      (other) => other === redirect || !hasOverlap(redirect.segments, other.segments),
    );
    if (rule && alone) {
      rules[rule[0]] = { redirect: { to: rule[1], status: redirect.permanent ? 308 : 307 } };
    } else {
      others.push(redirect);
    }
  }

  return { rules, others };
}
