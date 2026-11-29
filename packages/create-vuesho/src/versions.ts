import { version as aiVersion } from "../../ai/package.json" with { type: "json" };
import { version as algoliaVersion } from "../../algolia/package.json" with { type: "json" };
import {
  dependencies,
  devDependencies,
} from "../../create-vuesho-versions/package.json" with { type: "json" };
import { version as meilisearchVersion } from "../../meilisearch/package.json" with { type: "json" };
import { version as mixedbreadVersion } from "../../mixedbread/package.json" with { type: "json" };
import { version as oramaCloudVersion } from "../../orama-cloud/package.json" with { type: "json" };
import { version as typesenseVersion } from "../../typesense/package.json" with { type: "json" };
import { version as vueshoVersion } from "../../vuesho/package.json" with { type: "json" };

// The build writes the versions into the command, as create-fumapress does: the packages of Vuesho at their versions in
// the repository, and the others at the ranges of the private package `create-vuesho-versions`. That package depends on
// the packages of Vuesho that a site lists, so Tegami releases this one with them.
const ranges: Record<string, string> = {
  ...dependencies,
  ...devDependencies,
  vuesho: `^${vueshoVersion}`,
  "@vuesho/ai": `^${aiVersion}`,
  "@vuesho/algolia": `^${algoliaVersion}`,
  "@vuesho/meilisearch": `^${meilisearchVersion}`,
  "@vuesho/mixedbread": `^${mixedbreadVersion}`,
  "@vuesho/orama-cloud": `^${oramaCloudVersion}`,
  "@vuesho/typesense": `^${typesenseVersion}`,
};

/** The range of a package that a site lists. */
export function getRange(name: string): string {
  const range = ranges[name];
  if (!range || range.startsWith("workspace:")) {
    throw new Error(`create-vuesho has no version of ${name}: add it to create-vuesho-versions.`);
  }
  return range;
}
