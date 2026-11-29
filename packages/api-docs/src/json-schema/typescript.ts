import { generate } from "@fumari/json-schema-ts";
import { getRaw, type JsonSchema } from "./index";

/** Generates the TypeScript types of a schema of a document, or `undefined` when they can't be generated. */
export function generateTypeScriptDefinitions(
  schema: JsonSchema,
  {
    name,
    readOnly,
    writeOnly,
    document,
  }: {
    /** The name of the root type, like `CreatePetRequest`. */
    name: string;
    /** Includes the properties marked `readOnly`, which readers receive. */
    readOnly: boolean;
    /** Includes the properties marked `writeOnly`, which readers send. */
    writeOnly: boolean;
    /** The bundled document of the schema, which its `$ref`s point into. */
    document: object;
  },
): string | undefined {
  if (typeof schema !== "object") return;

  try {
    // `generate` resolves a `$ref` against the root of the schema it is given, so the root also gets the fields of the
    // document, for the references inside the document to resolve.
    return generate({ ...document, ...(getRaw(schema) as object) }, { name, readOnly, writeOnly });
  } catch (e) {
    console.warn("Failed to generate TypeScript definitions:", e);
  }
}
