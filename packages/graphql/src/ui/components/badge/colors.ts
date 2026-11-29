import type { BadgeColor } from "@vuesho/api-docs/ui/components/badge";

/** The color of the kind of an operation or a named type. */
export function getKindColor(kind: string): BadgeColor {
  switch (kind) {
    case "query":
    case "object":
    case "interface":
    case "union":
      return "green";
    case "mutation":
    case "input":
      return "blue";
    case "subscription":
      return "orange";
    default:
      return "gray";
  }
}
