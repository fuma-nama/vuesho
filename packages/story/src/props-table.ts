import { md } from "vuesho/client";
import { typeToString } from "./type-tree/stringify";
import type { ObjectNode } from "./type-tree/types";

export function renderPropsTable(controls: ObjectNode): string {
  const rows = [["Prop", "Type"]];
  for (const { name, type, required } of controls.properties) {
    rows.push([md.code(`${name}${required ? "" : "?"}`), md.code(typeToString(type))]);
  }

  return md.table(rows).trim();
}
