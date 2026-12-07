import type { AppShape, Plugin } from "vuesho/config";
import type { ActionResponse } from "./ui/components/feedback/schema";
import { feedbackPlugin, type FeedbackPluginTypes } from "./plugin";
import { VueshoError } from "vuesho/config";

export interface GitHubFeedbackPluginOptions {
  /** The repository that stores feedback. */
  storage: {
    /** The repository's owner, a user or an organization. */
    owner: string;
    /** The repository's name. */
    repo: string;
    /** The name of a discussion category, which must exist in the repository. */
    category: string;
  };
  /** The ID of the GitHub App installed on the repository, which writes the discussions. */
  appId: string;
  /** The GitHub App's private key, in PKCS#1 as GitHub gives it, or in PKCS#8. */
  privateKey: string;
}

interface RepositoryInfo {
  id: string;
  discussionCategories: { nodes: { id: string; name: string }[] };
}

const API = "https://api.github.com";
const HEADERS = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "@vuesho/feedback",
};

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

function toDerLength(length: number): number[] {
  if (length < DER_LONG_FORM) return [length];

  const bytes: number[] = [];
  for (let rest = length; rest > 0; rest >>= 8) bytes.unshift(rest & 0xff);
  return [DER_LONG_FORM | bytes.length, ...bytes];
}

const DER_LONG_FORM = 0x80;
const DER_SEQUENCE = 0x30;
const DER_OCTET_STRING = 0x04;
const PRIVATE_KEY_INFO_VERSION_0 = [0x02, 0x01, 0x00];
const RSA_ENCRYPTION_ALGORITHM = [
  0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00,
];

async function signAppJwt(appId: string, privateKey: string): Promise<string> {
  // An environment variable can hold the key on one line, with its line breaks written as `\n`.
  const pem = privateKey.replace(/\\n/g, "\n");
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, "")), (char) =>
    char.charCodeAt(0),
  );

  let pkcs8 = der;
  // Web Crypto imports a private key in PKCS#8 only, and GitHub gives it in PKCS#1, so the key goes in the
  // `PrivateKeyInfo` of PKCS#8 (RFC 5208).
  if (pem.includes("-----BEGIN RSA PRIVATE KEY-----")) {
    const head = [
      ...PRIVATE_KEY_INFO_VERSION_0,
      ...RSA_ENCRYPTION_ALGORITHM,
      DER_OCTET_STRING,
      ...toDerLength(der.length),
    ];
    pkcs8 = Uint8Array.from([
      DER_SEQUENCE,
      ...toDerLength(head.length + der.length),
      ...head,
      ...der,
    ]);
  }

  const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
  const key = await crypto.subtle.importKey("pkcs8", pkcs8, algorithm, false, ["sign"]);

  // https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-json-web-token-jwt-for-a-github-app
  const clockDriftSeconds = 30;
  const maxLifetimeSeconds = 600;
  const issuedAt = Math.floor(Date.now() / 1000) - clockDriftSeconds;
  const payload = { iat: issuedAt, exp: issuedAt + maxLifetimeSeconds, iss: appId };
  const encode = (value: object) => toBase64Url(new TextEncoder().encode(JSON.stringify(value)));
  const content = `${encode({ alg: "RS256", typ: "JWT" })}.${encode(payload)}`;
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(content));

  return `${content}.${toBase64Url(new Uint8Array(signature))}`;
}

/** Stores feedback as comments in GitHub Discussions through a GitHub App, with one discussion per page. */
export function githubFeedbackPlugin<C extends AppShape>(
  options: GitHubFeedbackPluginOptions,
): Plugin<C, FeedbackPluginTypes> {
  const { owner, repo, category: feedbackCategory } = options.storage;

  async function request<T>(path: string, token: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        ...HEADERS,
        Authorization: `Bearer ${token}`,
        ...(init?.body && { "Content-Type": "application/json" }),
      },
    });

    if (!response.ok) {
      throw new VueshoError(
        `GitHub answered ${response.status} to ${path}: ${await response.text()}`,
      );
    }

    return (await response.json()) as T;
  }

  let installation: { token: string; expiresAt: number } | undefined;
  async function queryGraphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
    const refreshBeforeExpiryMs = 60_000;
    if (!installation || installation.expiresAt - Date.now() <= refreshBeforeExpiryMs) {
      const { appId, privateKey } = options;
      if (!appId || !privateKey) {
        throw new VueshoError(
          "`appId` and `privateKey` of `githubFeedbackPlugin()` are empty: set them in the environment of the server, like `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY`.",
        );
      }

      const jwt = await signAppJwt(appId, privateKey);

      const { id } = await request<{ id: number }>(`/repos/${owner}/${repo}/installation`, jwt);
      const { token, expires_at } = await request<{ token: string; expires_at: string }>(
        `/app/installations/${id}/access_tokens`,
        jwt,
        { method: "POST" },
      );
      installation = { token, expiresAt: Date.parse(expires_at) };
    }

    const result = await request<{ data?: T; errors?: { message: string }[] }>(
      "/graphql",
      installation.token,
      { method: "POST", body: JSON.stringify({ query, variables }) },
    );

    if (result.errors?.length) {
      const messages = result.errors.map((error) => error.message);
      throw new VueshoError(`GitHub GraphQL: ${messages.join("\n")}`);
    }

    return result.data!;
  }

  let cachedDestination: RepositoryInfo | undefined;
  async function createDiscussionThread(pageId: string, body: string): Promise<ActionResponse> {
    cachedDestination ??= (
      await queryGraphql<{ repository: RepositoryInfo }>(
        `
          query ($owner: String!, $repo: String!) {
            repository(owner: $owner, name: $repo) {
              id
              discussionCategories(first: 25) {
                nodes {
                  id
                  name
                }
              }
            }
          }
        `,
        { owner, repo },
      )
    ).repository;
    const repository = cachedDestination;
    const category = repository.discussionCategories.nodes.find(
      (category) => category.name === feedbackCategory,
    );

    if (!category) {
      throw new Response(`Please create a "${feedbackCategory}" category in GitHub Discussion`, {
        status: 500,
      });
    }

    const title = `Feedback for ${pageId}`;
    const { search } = await queryGraphql<{ search: { nodes: { id: string; title: string }[] } }>(
      `
        query ($query: String!) {
          search(type: DISCUSSION, query: $query, first: 10) {
            nodes {
              ... on Discussion {
                id
                title
                url
              }
            }
          }
        }
      `,
      { query: `"${title}" in:title repo:${owner}/${repo} author:@me` },
    );
    const discussion = search.nodes.find((item) => item.title === title);

    if (discussion) {
      const result = await queryGraphql<{ addDiscussionComment: { comment: { url: string } } }>(
        `
          mutation ($body: String!, $discussionId: ID!) {
            addDiscussionComment(input: { body: $body, discussionId: $discussionId }) {
              comment {
                id
                url
              }
            }
          }
        `,
        { body, discussionId: discussion.id },
      );
      return { githubUrl: result.addDiscussionComment.comment.url };
    }

    const result = await queryGraphql<{ createDiscussion: { discussion: { url: string } } }>(
      `
        mutation ($repositoryId: ID!, $categoryId: ID!, $body: String!, $title: String!) {
          createDiscussion(
            input: {
              repositoryId: $repositoryId
              categoryId: $categoryId
              body: $body
              title: $title
            }
          ) {
            discussion {
              id
              url
            }
          }
        }
      `,
      { repositoryId: repository.id, categoryId: category.id, body, title },
    );
    return { githubUrl: result.createDiscussion.discussion.url };
  }

  return feedbackPlugin<C>({
    async onPageFeedbackAction(feedback) {
      return createDiscussionThread(
        new URL(feedback.url).pathname,
        `[${feedback.opinion}] ${feedback.message}\n\n> Forwarded from user feedback.`,
      );
    },
    async onTextFeedbackAction(feedback) {
      const url = new URL(feedback.url);
      url.hash = feedback.blockId;

      return createDiscussionThread(
        url.pathname,
        `> ${feedback.blockBody}\n\n${feedback.message}\n\n> [Forwarded from user feedback](${url.href}).`,
      );
    },
  });
}
