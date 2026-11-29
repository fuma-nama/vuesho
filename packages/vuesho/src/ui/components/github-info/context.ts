import type { FetchRepositoryInfoOptions, RepositoryInfo } from "./index";

export async function fetchRepositoryInfo({
  owner,
  repo,
  token,
  baseUrl = "https://api.github.com",
  fetchOptions = {},
}: FetchRepositoryInfoOptions): Promise<RepositoryInfo> {
  const endpoint = `${baseUrl}/repos/${owner}/${repo}`;
  const headers = new Headers(fetchOptions.headers);

  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(endpoint, {
    ...fetchOptions,
    headers,
  });

  if (!response.ok) {
    const message = await response.text();

    throw new Error(`Failed to fetch repository data: ${message}`);
  }

  const data = await response.json();
  return {
    stars: data.stargazers_count,
    forks: data.forks_count,
  };
}

export const formatterOptions: Intl.NumberFormatOptions = {
  notation: "compact",
  maximumFractionDigits: 1,
};

export const defaultFormatter = new Intl.NumberFormat(undefined, formatterOptions);

export const promises: Record<string, Promise<RepositoryInfo>> = {};
