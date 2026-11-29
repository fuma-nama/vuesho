// This is an entry of its own, since it reads files and fetches URLs on the server, while the other entries of
// `@vuesho/api-docs` run in the app too.
import { bundle as bundleRefs, type LoaderPlugin } from "@scalar/json-magic/bundle";
import { fetchUrls, parseJson, parseYaml, readFiles } from "@scalar/json-magic/bundle/plugins/node";
import { VueshoError } from "vuesho/config";

export interface BundleOptions {
  /**
   * Transform each document before bundling embeds it: the input document itself, and every referenced external document.
   */
  transform?: (document: unknown) => unknown;
  /** Called with each local file that the bundle reads, the document and the files its `$ref`s name. */
  onRead?: (file: string) => void;
}

/**
 * Resolves the external `$ref`s of a document, file paths and URLs, and embeds them in its `x-ext` section, so its
 * `$ref`s are all in the document, like `#/x-ext/.../schema`. It is `bundle()` of `@fumadocs/json-schema/bundle`.
 */
export async function bundle<S extends object>(
  input: S | string,
  { transform, onRead }: BundleOptions = {},
): Promise<S> {
  const errors: string[] = [];
  // Scalar's loader of local files, which also tells `onRead` of each file it reads.
  const fileLoader = readFiles();
  const localFiles: LoaderPlugin = {
    ...fileLoader,
    exec(file, options) {
      onRead?.(file);
      return fileLoader.exec(file, options);
    },
  };
  let loaders: LoaderPlugin[] = [localFiles, fetchUrls(), parseJson(), parseYaml()];

  if (transform) {
    if (typeof input !== "string") input = transform(input) as S;

    // Each document a loader reads is transformed before it is embedded.
    loaders = loaders.map((loader) => ({
      ...loader,
      async exec(value, options) {
        const result = await loader.exec(value, options);
        return result.ok ? { ...result, data: transform(result.data) } : result;
      },
    }));
  }

  const result = await bundleRefs(input as string | Record<string, unknown>, {
    plugins: loaders,
    treeShake: true,
    hooks: {
      onResolveError(node) {
        errors.push(String(node.$ref));
      },
    },
  });
  if (errors.length > 0) throw new VueshoError(`Failed to resolve $ref: ${errors.join(", ")}`);

  return result as S;
}
