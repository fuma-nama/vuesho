import { md } from "vuesho/client";
import { typeToString } from "./type-tree/stringify";
import type { ObjectNode } from "./type-tree/types";

/**
 * The table of the props and slots of a story's component, with their types as the controls have them, which an agent
 * and the Markdown of the page read in place of the live preview.
 */
export function renderPropsTable(controls: ObjectNode): string {
  const rows = [["Prop", "Type"]];
  for (const { name, type, required } of controls.properties) {
    rows.push([md.code(`${name}${required ? "" : "?"}`), md.code(typeToString(type))]);
  }

  return md.table(rows).trim();
}
