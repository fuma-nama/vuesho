// A port of `schema.ts` of Fumapress without zod, which would add 8 MB to an install. Like an object schema of zod,
// each parser keeps only the known fields.

export interface BlockFeedback {
  /** The full URL of the page the feedback was sent from. */
  url: string;
  blockId: string;
  message: string;
  /** The text the reader selected in the block. */
  blockBody: string;
}

export interface PageFeedback {
  opinion: "good" | "bad";
  /** The full URL of the page the feedback was sent from. */
  url: string;
  message: string;
}

export interface ActionResponse {
  githubUrl?: string;
  emailSent?: boolean;
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isString = (value: unknown): value is string => typeof value === "string";
const isUrl = (value: unknown): value is string => isString(value) && URL.canParse(value);

export function parseBlockFeedback(value: unknown): BlockFeedback | undefined {
  if (!isObject(value)) return;
  const { url, blockId, message, blockBody } = value;
  if (isUrl(url) && isString(blockId) && isString(message) && isString(blockBody)) {
    return { url, blockId, message, blockBody };
  }
}

export function parsePageFeedback(value: unknown): PageFeedback | undefined {
  if (!isObject(value)) return;
  const { opinion, url, message } = value;
  if ((opinion === "good" || opinion === "bad") && isUrl(url) && isString(message)) {
    return { opinion, url, message };
  }
}

export function parseActionResponse(value: unknown): ActionResponse | undefined {
  if (!isObject(value)) return;
  const { githubUrl, emailSent } = value;
  if (githubUrl !== undefined && !isString(githubUrl)) return;
  if (emailSent !== undefined && typeof emailSent !== "boolean") return;
  return { githubUrl, emailSent } as ActionResponse;
}
