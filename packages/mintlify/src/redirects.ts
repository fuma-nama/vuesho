import type { MintlifyRedirect } from "./docs-json";
import { VueshoError } from "vuesho/config";

// The patterns of `redirects`: https://www.mintlify.com/docs/create/redirects

interface Segment {
  type: "text" | "param" | "rest" | "partial";
  value: string;
}

export interface Redirect {
  source: string;
  segments: Segment[];
  destination: string;
  permanent: boolean;
}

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

function rankOf({ segments }: Redirect): number {
  let rank = 0;

  for (const { type } of segments) {
    if (type === "partial") return 1;
    if (type !== "text") rank = 2;
  }

  return rank;
}

interface PatternMatch {
  params: Map<string, string[]>;
  partialWildcardText: string;
}

function matchPattern(pattern: Segment[], segments: string[]): PatternMatch | undefined {
  const params = new Map<string, string[]>();
  let partialWildcardText = "";

  for (const [i, part] of pattern.entries()) {
    if (part.type === "rest") {
      params.set(part.value, segments.slice(i));
      return { params, partialWildcardText };
    }

    const segment = segments[i];
    if (
      segment === undefined ||
      (part.type === "text" && segment !== part.value) ||
      (part.type === "partial" && !segment.startsWith(part.value))
    ) {
      return;
    }

    if (part.type === "param") params.set(part.value, [segment]);
    if (part.type === "partial") partialWildcardText = segment.slice(part.value.length);
  }

  if (segments.length === pattern.length) return { params, partialWildcardText };
}

function fillDestination(destination: string, { params, partialWildcardText }: PatternMatch) {
  return destination.replace(/:(\w+)\*?|\*/g, (_match, name?: string) =>
    name === undefined ? partialWildcardText : (params.get(name)?.join("/") ?? ""),
  );
}

function removeTrailingSlash(path: string): string {
  return path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;
}

export function createRedirects(
  redirects: Redirect[],
): (path: string) => { destination: string; permanent: boolean } | undefined {
  const ranked = redirects.toSorted((a, b) => rankOf(a) - rankOf(b));

  return (path) => {
    const segments = path.split("/").filter((segment) => segment.length > 0);

    for (const { segments: pattern, destination, permanent } of ranked) {
      const match = matchPattern(pattern, segments);
      if (match) {
        return { destination: removeTrailingSlash(fillDestination(destination, match)), permanent };
      }
    }
  };
}

function hasOverlap(a: Segment[], b: Segment[]): boolean {
  const [x, ...xs] = a;
  const [y, ...ys] = b;
  if (x?.type === "rest" || y?.type === "rest") return true;
  if (x === undefined || y === undefined) return x === y;
  if (x.type === "text" && y.type === "text" && x.value !== y.value) return false;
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

function toRouteRule({ segments, destination }: Redirect): [path: string, to: string] | undefined {
  const last = segments.at(-1);
  const rest = last?.type === "rest" ? last : undefined;
  const prefix = rest ? segments.slice(0, -1) : segments;
  if (!prefix.every((segment) => segment.type === "text")) return;

  const path = prefix.map((segment) => `/${segment.value}`).join("");
  if (!rest) {
    if (!destination.includes(":") || URL.canParse(destination)) return [path || "/", destination];
    return;
  }

  const target = /^(.*?)\/?:(\w+)\*$/.exec(destination);
  if (target?.[2] === rest.value && !/:\w/.test(target[1]!.replace(/^\w+:\/\//, ""))) {
    return [`${path}/**`, `${target[1]}/**`];
  }
}

export function redirectRules(redirects: Redirect[]): {
  rules: Record<string, { redirect: { to: string; status: 307 | 308 } }>;
  others: Redirect[];
} {
  const rules: Record<string, { redirect: { to: string; status: 307 | 308 } }> = {};
  const others: Redirect[] = [];

  for (const redirect of redirects) {
    const rule = toRouteRule(redirect);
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
