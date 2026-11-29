import type { ChangelogEntry } from "./types";
import { VueshoError } from "vuesho/config";

interface GitHubChangelogEntry extends ChangelogEntry {
  prerelease: boolean;
}

export interface GitHubReleasesOptions {
  /** The repository's owner, a user or an organization. */
  owner: string;
  /** The repository's name. */
  repo: string;
  /** A GitHub access token. Without one, GitHub allows 60 requests per hour. */
  token?: string;
  /** The page of releases, from 1. @defaultValue 1 */
  page?: number;
  /** Releases per page, up to 100. @defaultValue 30 */
  perPage?: number;
  /** The GitHub API's base URL. @defaultValue "https://api.github.com" */
  baseUrl?: string;
}

interface GitHubReleases {
  entries: GitHubChangelogEntry[];
  /** None on the last page. */
  nextPage?: number;
}

interface Release {
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
  created_at: string;
  published_at: string | null;
  html_url: string;
}

/**
 * Gets a page of the published releases of a GitHub repository, with the notes of each release in `content`.
 */
export async function fetchGitHubReleases({
  owner,
  repo,
  token,
  page = 1,
  perPage = 30,
  baseUrl = "https://api.github.com",
}: GitHubReleasesOptions): Promise<GitHubReleases> {
  const headers = new Headers({ accept: "application/vnd.github+json" });
  if (token) headers.set("authorization", `Bearer ${token}`);

  const url = `${baseUrl}/repos/${owner}/${repo}/releases?per_page=${perPage}&page=${page}`;
  const response = await fetch(url, { headers });
  // GitHub serves only the first 1000 releases, or 10000 with a token, and answers deeper pages with a 422.
  if (response.status === 422) return { entries: [] };
  if (!response.ok) {
    throw new VueshoError(`Failed to fetch releases of ${owner}/${repo}: ${await response.text()}`);
  }

  const releases = (await response.json()) as Release[];
  const published = releases.filter((release) => !release.draft);
  const entries = published.map((release): GitHubChangelogEntry => {
    // The title names the package of a release of a group, like `create-fumadocs-app@1.0.0` tagged `cli@1.0.0`.
    const version = parseVersion(release.name ?? "") ?? parseVersion(release.tag_name);

    return {
      id: release.tag_name,
      title: release.name || release.tag_name,
      date: new Date(release.published_at ?? release.created_at).toISOString(),
      versions: version && [version],
      url: release.html_url,
      content: release.body || undefined,
      prerelease: release.prerelease,
    };
  });

  const hasNext = response.headers.get("link")?.includes('rel="next"');
  return { entries, nextPage: hasNext ? page + 1 : undefined };
}

/** The package and the version of a release name or tag like `vuesho@1.0.0`. */
function parseVersion(text: string) {
  const match = /^(\S+)@(\d\S*)$/.exec(text);
  if (match) return { name: match[1]!, version: match[2]! };
}
