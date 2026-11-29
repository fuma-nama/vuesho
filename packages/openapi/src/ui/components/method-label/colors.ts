import type { BadgeColor } from "@vuesho/api-docs/ui/components/badge";

// Reads are green, QUERY is a read with a body between GET and POST, and other methods are gray.
export const methodColors: Record<string, BadgeColor> = {
  GET: "green",
  HEAD: "green",
  QUERY: "cyan",
  POST: "blue",
  PUT: "yellow",
  PATCH: "orange",
  DELETE: "red",
};
