import { VueshoError } from "../site/error";
import type { CollectionFiles, CollectionKind } from "./define";

/**
 * `#vuesho/collections`, the files of a collection by its signature. The plugins of Vuesho serve it: on the server, the
 * files the build read, or `undefined`; in the build's run of the config, a reader of a data collection, or for a
 * collection of pages the error that reading it gives. Elsewhere, like in a test of a plugin or a package that the
 * build leaves to Node, a collection has no files, and this module is the one Node and Vite resolve.
 */
export function getCollectionFiles(
  _signature: string,
  kind: CollectionKind,
  options: unknown,
): (() => CollectionFiles) | string | undefined {
  return () => {
    const dir = (options as { dir?: string } | undefined)?.dir ?? "content";
    throw new VueshoError(
      `\`${kind}()\` of the folder "${dir}" has no files here: Vuesho reads the files of a collection for a site, so read them where \`vuesho dev\`, \`vuesho build\` or the built server runs \`vuesho.config\`.`,
    );
  };
}
