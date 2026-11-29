/**
 * The changelog of a site on the server. `changelogPlugin()` shows the release notes of content sources on one page,
 * like the pages that `changelogPages()` of `@vuesho/changelog/tegami` writes, and `fetchGitHubReleases()` gets the releases
 * of a GitHub repository for a page of your own.
 *
 * @module
 */
export { changelogPlugin, type ChangelogPluginOptions } from "./plugin";
export { fetchGitHubReleases, type GitHubReleasesOptions } from "./github";
export type { ChangelogEntry } from "./types";
