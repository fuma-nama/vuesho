import {
  parseActionResponse,
  parseBlockFeedback,
  parsePageFeedback,
  type ActionResponse,
  type BlockFeedback,
  type PageFeedback,
} from "../schema";

export type FeedbackAction<T> = string | ((feedback: T) => Promise<ActionResponse>);

export type FeedbackResult<T> = T & { response: ActionResponse };

export async function send<T>(action: FeedbackAction<T>, feedback: T): Promise<ActionResponse> {
  if (typeof action === "function") return action(feedback);
  const result = await fetch(action, {
    method: "POST",
    body: JSON.stringify(feedback),
  });

  if (!result.ok) throw new Error(await result.text());
  return result.json();
}

function resultParser<T>(parse: (value: unknown) => T | undefined) {
  return (value: unknown): FeedbackResult<T> | null => {
    const feedback = parse(value);
    const response = parseActionResponse((value as { response?: unknown } | null)?.response);
    return feedback && response ? { ...feedback, response } : null;
  };
}

export const parsePageFeedbackResult = resultParser<PageFeedback>(parsePageFeedback);
export const parseBlockFeedbackResult = resultParser<BlockFeedback>(parseBlockFeedback);
