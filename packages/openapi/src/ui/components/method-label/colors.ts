import type { BadgeColor } from "@vuesho/api-docs/ui/components/badge";

export const methodColors: Record<string, BadgeColor> = {
  GET: "green",
  HEAD: "green",
  QUERY: "cyan",
  POST: "blue",
  PUT: "yellow",
  PATCH: "orange",
  DELETE: "red",
};
