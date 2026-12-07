import { VueshoError } from "../site/error";
import type { CollectionFiles, CollectionKind } from "./define";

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
