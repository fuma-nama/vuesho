import type { LinearClient } from "@linear/sdk";
import { vi } from "vitest";
import type { LinearDocumentNode } from "../src/source";

export function doc(
  id: string,
  title: string,
  options: Partial<LinearDocumentNode> = {},
): LinearDocumentNode {
  const slugId = id.padEnd(12, "0");
  return {
    id,
    slugId,
    title,
    icon: null,
    content: `# ${title}`,
    url: `https://linear.app/acme/document/${title.toLowerCase()}-${slugId}`,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-02T00:00:00.000Z",
    sortOrder: 0,
    subDocumentSortOrder: null,
    parentDocument: null,
    ...options,
  };
}

export function createClient(
  documents: LinearDocumentNode[],
  { pageSize = 100, signed = (content: string) => content } = {},
) {
  const rawRequest = vi.fn(
    async (
      query: string,
      variables: { after?: string; id?: string },
      headers?: Record<string, string>,
    ) => {
      if (query.includes("VueshoDocument(")) {
        const content = documents.find((each) => each.id === variables.id)?.content ?? null;
        const sign = content && headers?.["public-file-urls-expire-in"];
        return { data: { document: { content: sign ? signed(content) : content } } };
      }

      const start = variables.after ? Number(variables.after) : 0;
      const end = start + pageSize;
      return {
        data: {
          documents: {
            nodes: documents.slice(start, end),
            pageInfo: {
              hasNextPage: end < documents.length,
              endCursor: end < documents.length ? String(end) : null,
            },
          },
        },
      };
    },
  );
  const signingCalls = () =>
    rawRequest.mock.calls.filter(([query]) => query.includes("VueshoDocument("));

  return {
    client: { client: { rawRequest } } as unknown as LinearClient,
    rawRequest,
    signingCalls,
  };
}
