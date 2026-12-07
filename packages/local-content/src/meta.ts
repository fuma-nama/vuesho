import { pathToFileURL } from "node:url";
import type { SourceConfig } from "vuesho/config";
import type { StandardSchemaV1 } from "vuesho/content";
import type { LocalFile } from "./content";
import { VueshoError } from "vuesho/config";

type MetaData = SourceConfig["metaData"];
type Params = Record<string, string>;

function unwrapResult(result: StandardSchemaV1.Result<unknown>): MetaData {
  if (!result.issues) return result.value as MetaData;

  const issues = result.issues.map((issue) => {
    const at = issue.path?.map((key) => String(typeof key === "object" ? key.key : key)).join(".");
    return at ? `${at}: ${issue.message}` : issue.message;
  });

  throw new Error(issues.join(", "));
}

/**
 * Parses a meta file, a `.json` or `.yaml` file or a module like `meta.ts`, and validates it with `schema`. A module
 * exports its data, or a function of the params of its folder, and `staticParams`, the params of its pages.
 */
export async function parseMeta(
  file: LocalFile,
  schema: StandardSchemaV1,
): Promise<{ type: "meta"; data: MetaData; dataAt?: (params: Params) => Promise<MetaData> }> {
  const validate = async (value: unknown) =>
    unwrapResult(await schema["~standard"].validate(value));

  if (file.path.endsWith(".json")) {
    const data = JSON.parse(await file.read());
    return { type: "meta", data: await validate(data) };
  }

  if (file.path.endsWith(".yaml")) {
    const { parse } = await import("yaml");
    const data = parse(await file.read());
    return { type: "meta", data: await validate(data) };
  }

  // Node keeps an imported module by its URL (https://nodejs.org/api/esm.html#urls), so a new query imports the changed
  // module again.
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
    async dataAt(params) {
      try {
        return await validate(value(params));
      } catch (error) {
        throw new VueshoError(`at ${JSON.stringify(params)}: ${(error as Error).message}`, {
          file: file.absolutePath,
        });
      }
    },
  };
}
