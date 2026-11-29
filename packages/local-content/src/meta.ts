import { pathToFileURL } from "node:url";
import type { SourceConfig } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import type { LocalFile } from "./content";
import { VueshoError } from "vuesho/config";

type MetaData = SourceConfig["metaData"];
type Params = Record<string, string>;

/** The value of a result of a Standard Schema, or an error with the path of each issue. */
function unwrapResult(result: StandardSchemaV1.Result<unknown>): MetaData {
  if (!result.issues) return result.value as MetaData;

  const issues = result.issues.map((issue) => {
    const at = issue.path?.map((key) => String(typeof key === "object" ? key.key : key)).join(".");
    return at ? `${at}: ${issue.message}` : issue.message;
  });

  throw new Error(issues.join(", "));
}

/**
 * Parses a meta file and validates it with `schema`. A meta file is a `.json` or `.yaml` file, or a module like
 * `meta.ts` that the server imports, whose default export is its data or a function of the params of its folder, like
 * `[framework]/meta.ts`. Its export `staticParams` lists the params of the pages in the folder, as in a collection.
 */
export async function parseMeta(
  file: LocalFile,
  schema: StandardSchemaV1,
): Promise<{ type: "meta"; data: MetaData; dataAt?: (params: Params) => MetaData }> {
  const validate = async (value: unknown) =>
    unwrapResult(await schema["~standard"].validate(value));

  if (file.path.endsWith(".json")) {
    const data = JSON.parse(await file.read());
    return { type: "meta", data: await validate(data) };
  }

  if (file.path.endsWith(".yaml")) {
    // Only a site with YAML loads the parser.
    const { parse } = await import("yaml");
    const data = parse(await file.read());
    return { type: "meta", data: await validate(data) };
  }

  // `import()` keeps a module by its URL, so a new query imports the module again once it changed.
  const url = pathToFileURL(file.absolutePath);
  url.searchParams.set("t", String(Date.now()));
  const { default: value, staticParams } = (await import(/* @vite-ignore */ url.href)) as {
    default?: unknown;
    staticParams?: Params[];
  };

  if (typeof value !== "function") {
    const data = staticParams === undefined ? value : { ...(value as object), staticParams };
    return { type: "meta", data: await validate(data) };
  }

  return {
    type: "meta",
    data: staticParams === undefined ? {} : { staticParams },
    // The loader reads the data of a folder with params synchronously, so the schema has to validate synchronously.
    dataAt(params) {
      const result = schema["~standard"].validate(value(params));
      if (result instanceof Promise) {
        throw new VueshoError(
          `The schema of the meta files validates ${file.absolutePath} asynchronously: a meta file of a folder with params is read synchronously, so give it a synchronous schema.`,
        );
      }

      try {
        return unwrapResult(result);
      } catch (error) {
        throw new VueshoError(`at ${JSON.stringify(params)}: ${(error as Error).message}`, {
          file: file.absolutePath,
        });
      }
    },
  };
}
