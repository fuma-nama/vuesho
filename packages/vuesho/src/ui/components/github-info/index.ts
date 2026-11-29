import type { AnchorHTMLAttributes, HTMLAttributes } from "vue";

export { fetchRepositoryInfo } from "./context";
export { default as GithubInfo } from "./GithubInfo.vue";

export interface FetchRepositoryInfoOptions {
  owner: string;
  repo: string;

  baseUrl?: string;
  token?: string;
  fetchOptions?: RequestInit;
}

export interface RepositoryInfo {
  stars: number;
  forks: number;
}

/**
 * There is no `token` prop, because the props of a component reach the browser. To use a token, fetch on the server and
 * pass `info`.
 */
export interface GithubInfoProps
  extends Omit<FetchRepositoryInfoOptions, "token">, /* @vue-ignore */ AnchorHTMLAttributes {
  class?: HTMLAttributes["class"];
  locale?: Intl.LocalesArgument;
  /**
   * The numbers from the server, as the value of a data route whose `load` calls `fetchRepositoryInfo()`. Without it,
   * the component fetches them in the browser once it is mounted.
   */
  info?: RepositoryInfo;
}
