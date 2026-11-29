import type { OramaCloudSearchParams } from "@orama/core";

/** What the plugin gives the dialog besides the options of every search plugin. */
export interface OramaCloudValues {
  projectId: string;
  apiKey: string;
  datasource: string;
  showOrama?: boolean;
  searchOptions?: Partial<OramaCloudSearchParams>;
}
